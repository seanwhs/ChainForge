/**
 * Rule factory: parsed detection -> canonical rule + Sigma / Splunk / Elastic / Sentinel output.
 * Faithful port of chainforge/rules.py.
 */
import { dumpYaml } from "./sigma-yaml";
import { parseLogic, type Node, type Branch, type Agg } from "./rulelogic";
import { pyrepr, g6 } from "./util";

export const DIALECTS = ["sigma", "spl", "esql", "kql"] as const;
export type Dialect = (typeof DIALECTS)[number];

type Dict = Record<string, unknown>;
type Detection = Dict;
type TelemetryEvent = Dict;

export interface Rule {
  id: string;
  title?: string;
  description?: string;
  severity: string;
  stageIds: string[];
  controlIds: string[];
  sources: string[];
  declared_sources: string[];
  tables: string[];
  branches: Branch[];
  ok: boolean;
  issues: string[];
  named_lists: string[];
  tactics: string[];
  fields: string[];
  field_gaps: Record<string, string[]>;
  logic?: string;
}

const LOGSOURCE_HINTS: Record<string, [string, string]> = {
  "Identity provider": ["authentication", "okta"],
  "Administrative interface": ["application", "admins"],
  "Workflow platform": ["application", "orchestrator"],
  "API gateway": ["webserver", "gateway"],
  "Sandbox service": ["process_creation", "sandbox"],
  "Egress proxy": ["firewall", "proxy"],
  "Session cache": ["database", "cache"],
  "MCP gateway": ["application", "mcp"],
  "Credential broker": ["application", "credential_broker"],
  "Relational database": ["database", "sql"],
  "Middleware": ["application", "middleware"],
  "Data warehouse": ["database", "warehouse"],
  "Internal service mesh": ["application", "service_mesh"],
};

export function tableToEvent(tables: string[], events: TelemetryEvent[]): string[] {
  const hits: string[] = [];
  for (const t of tables) {
    const needle = t.replace(/s$/, "").toLowerCase().replace(/_/g, "");
    for (const ev of events) {
      const name = String(ev["name"] ?? "").toLowerCase().replace(/ /g, "");
      const src = String(ev["source"] ?? "").toLowerCase().replace(/ /g, "");
      if (needle && (name.includes(needle) || src.includes(needle) || String(ev["id"]).toLowerCase().includes(needle))) {
        hits.push(String(ev["id"]));
      }
    }
  }
  return [...new Set(hits)].sort();
}

function walkLeaves(node: unknown, acc: Node[] = []): Node[] {
  const n = node as Node;
  if (!n || typeof n !== "object") return acc;
  if (["=", "!=", ">", ">=", "<", "<=", "like", "nlike", "in", "notin", "isnull", "notnull", "between", "notbetween"].includes(n.op)) {
    acc.push(n);
  }
  for (const c of n.args ?? []) walkLeaves(c, acc);
  return acc;
}

function allFields(branches: Branch[]): string[] {
  const out = new Set<string>();
  for (const br of branches) {
    for (const l of walkLeaves(br.where)) if (l.field) out.add(l.field);
    for (const g of br.group_by) out.add(g);
    for (const a of br.having) if (a.field && a.field !== "*") out.add(a.field);
  }
  return [...out];
}

function severityFrom(detection: Detection, parsed: { title?: string }): string {
  const text = `${String(detection["title"] ?? "")} ${String(detection["hypothesis"] ?? "")}`.toLowerCase();
  if (["mcp", "credential", "saml", "session-key", "unauthenticated"].some((k) => text.includes(k))) return "critical";
  if (["bulk", "metadata", "nested", "egress", "specification", "document"].some((k) => text.includes(k))) return "high";
  return "medium";
}

export function buildRule(detection: Detection, telemetryEvents: TelemetryEvent[]): Rule {
  const parsed = parseLogic(detection);
  const evMap = new Map(telemetryEvents.map((e) => [String(e["id"]), e]));
  const fields = new Map(telemetryEvents.map((e) => [String(e["id"]), new Map((e["fields"] as Dict[] | undefined)?.map((f) => [String(f["name"]), f]))]));
  const declared = parsed.sources.filter((s) => evMap.has(s));
  const sources = declared.length ? declared : tableToEvent(parsed.tables, telemetryEvents);
  const namedLists = [...new Set(parsed.branches.flatMap((br) => walkLeaves(br.where).filter((l) => l.named_list).map((l) => String(l.list_name))))].sort();
  const rule: Rule = {
    id: parsed.id,
    title: parsed.title,
    description: parsed.hypothesis,
    severity: severityFrom(detection, parsed),
    stageIds: parsed.stageIds,
    controlIds: parsed.controlIds,
    sources,
    declared_sources: parsed.sources,
    tables: parsed.tables,
    branches: parsed.branches,
    ok: parsed.ok,
    issues: parsed.issues,
    named_lists: namedLists,
    tactics: (detection["atlas"] as string[]) ?? (detection["tactics"] as string[]) ?? [],
    fields: [...new Set(allFields(parsed.branches))].sort(),
    field_gaps: {},
    logic: detection["logic"] as string,
  };
  for (const src of sources) {
    const have = fields.get(src);
    if (!have) continue;
    const missing = rule.fields.filter((f) => have.size > 0 && !have.has(f) && !["ts", "count", "*"].includes(f));
    if (missing.length) rule.field_gaps[src] = missing;
  }
  return rule;
}

// ---------------------------------------------------------------- renderers
function logsourceFor(rule: Rule): Dict {
  let category = "authentication";
  for (const c of rule.tables) {
    if (c.includes("gateway") || c.includes("http")) category = "webserver";
    else if (c.startsWith("db")) category = "database";
    else if (c.includes("sandbox") || c.includes("exec")) category = "process_creation";
    else if (c.includes("cache")) category = "database";
    else if (c.includes("mcp") || c.includes("credential") || c.includes("middleware")) category = "application";
  }
  return { category, product: "enterprise", service: rule.tables[0] ?? "unknown" };
}

function falsepositivesFor(rule: Rule): string[] {
  const text = `${rule.title ?? ""} ${rule.description ?? ""}`.toLowerCase();
  const out: string[] = [];
  if (text.includes("administrative") || text.includes("admin")) out.push("Legitimate maintenance window by a named operator");
  if (text.includes("egress") || text.includes("denied")) out.push("Misconfigured integration retrying a blocked destination");
  if (text.includes("metadata") || text.includes("bulk") || text.includes("config_read") || text.includes("cross-host")) out.push("Automated inventory, migration, or ETL service login");
  if (text.includes("cache")) out.push("Cache warm-up or session migration tooling");
  if (text.includes("identity") || text.includes("agent")) out.push("New agent deployment that has not registered an identity yet");
  return out.length ? out : ["Analyst review pending — no pipeline-specific false positives recorded yet"];
}

/** Render 4.0 as 4 so pasted rules look hand-written. NB: Python's float(True)->1.0 means
 * booleans land as 1/0 here, exactly like the original _iv(). */
function iv(v: unknown): unknown {
  if (typeof v === "boolean") return v ? 1 : 0;
  const f = typeof v === "number" ? v : parseFloat(String(v));
  if (!Number.isFinite(f)) return v;
  return Number.isInteger(f) ? Math.round(f) : f;
}

function flatten(node: unknown): string {
  const n = node as Node;
  if (!n || typeof n !== "object") return String(n);
  const op = n.op;
  if (op === "and" || op === "or") {
    const joiner = op === "and" ? " AND " : " OR ";
    return n.args!.map((a) => ((a.op === "and" || a.op === "or") ? `(${flatten(a)})` : flatten(a))).join(joiner);
  }
  if (op === "not") return `NOT ${flatten(n.args![0])}`;
  if (op === "const_true") return "*";
  let f = String(n.field ?? "?");
  if (n.func === "hour" || (f === "ts" && (op === "between" || op === "notbetween"))) f = `hour(${f})`;
  if (op === "isnull") return `${f} IS NULL`;
  if (op === "notnull") return `${f} IS NOT NULL`;
  if (op === "in" || op === "notin") {
    const vs = n.values ?? [`@${n.list_name ?? "list"}`];
    return `${f} ${op === "notin" ? "NOT IN" : "IN"} (${vs.map(pyrepr).join(", ")})`;
  }
  if (op === "between" || op === "notbetween") {
    const [lo, hi] = ((n.value as unknown[]) ?? [0, 0]).slice(0, 2).map(iv);
    return `${f}${op === "notbetween" ? " NOT" : ""} BETWEEN ${lo} AND ${hi}`;
  }
  if (op === "like" || op === "nlike") return `${f} ${op === "nlike" ? "NOT LIKE" : "LIKE"} ${pyrepr(n.value)}`;
  if (op === "unknown") return String(n.text ?? "");
  return `${f} ${op} ${pyrepr(iv(n.value))}`;
}

function aggs(branch: Branch): Agg[] {
  return branch.having.filter((a) => !a.implicit);
}

function aggSpec(branch: Branch): string {
  const list = aggs(branch);
  if (!list.length) return "";
  const joiners = branch.having_logic ?? list.slice(1).map(() => "or");
  const terms = list.map((a) => {
    const inner = a.distinct ? `DISTINCT ${a.field}` : a.field !== "*" ? a.field : "*";
    const fn = a.fn === "count" ? "COUNT" : a.fn.toUpperCase();
    return `${fn}(${inner}) ${a.cmp} ${iv(a.value)}`;
  });
  let out = terms[0];
  joiners.forEach((j, i) => {
    if (i + 1 < terms.length) out += ` ${j.toUpperCase()} ${terms[i + 1]}`;
  });
  const group = (branch.group_by.join(", ")) || "all matching events";
  const window = branch.within_minutes ?? branch.bucket ?? "";
  return `${out} grouped by ${group}` + (window ? ` per ${window}` : "");
}

function alias(a: Agg, i: number): string {
  const field = String(a.field ?? "*").replace(/\*/g, "events");
  const fn = a.distinct ? "dc" : a.fn ?? "count";
  return field.length < 24 ? `${fn}_${field}_${i}` : `${fn}_${i}`;
}

export function toUuid(detectId: string): string {
  let h = 0n;
  const MASK = (1n << 128n) - 1n;
  for (const ch of detectId) {
    h = (h * 131n + BigInt(ch.codePointAt(0)!)) & MASK;
  }
  const hi = Number((h >> 96n) & 0xffffffffn).toString(16).padStart(8, "0");
  const lo = (h & ((1n << 48n) - 1n)).toString(16).padStart(12, "0");
  return `${hi}-0000-4000-8000-${lo}`;
}

// ---------------------------------------------------------------- sigma
const SIGMA_OPS: Record<string, string> = { "<": "|lt", "<=": "|lte", ">": "|gt", ">=": "|gte", "!=": "|not" };

export function toSigma(rule: Rule, registryLabel = "Chained AI & Enterprise Defense"): string {
  const det: Dict = {};
  const names: string[] = [];
  const named: Record<string, string> = {};
  const negFilters: string[] = [];
  const posFilters: string[] = [];
  rule.branches.forEach((br, idx) => {
    const i = idx + 1;
    const sel: Dict = {};
    for (const leaf of walkLeaves(br.where)) {
      const f = String(leaf.field ?? "field");
      const op = leaf.op;
      if (op === "isnull") sel[`${f}|null`] = true;
      else if (op === "notnull") sel[`${f}|null`] = false;
      else if (op === "in" || op === "notin") {
        if (leaf.named_list) {
          const lname = String(leaf.list_name);
          named[f] = lname;
          if (op === "notin") negFilters.push(`allowlist_${lname}`);
          else posFilters.push(`allowlist_${lname}`);
        } else {
          sel[f] = (leaf.values ?? []).map(iv);
          if (op === "notin") {
            negFilters.push(`not_${f}`);
            det[`not_${f}`] = { [f]: (leaf.values ?? []).map(iv) };
          }
        }
      } else if (op === "like" || op === "nlike") {
        sel[op === "like" ? f : `${f}|contains`] = String(leaf.value ?? "").replace(/%/g, "*");
      } else if (op === "between" || op === "notbetween") {
        const [lo, hi] = ((leaf.value as unknown[]) ?? [0, 0]).slice(0, 2).map(iv);
        if (op === "notbetween") {
          sel[`not_${f}_range`] = { range: { lt: lo, gt: hi } };
          negFilters.push(`not_${f}_range`);
        } else {
          sel[`${f}|range`] = { gte: lo, lte: hi };
        }
      } else {
        sel[f + (SIGMA_OPS[op] ?? "")] = iv(leaf.value);
      }
    }
    if (!Object.keys(sel).length) sel["event_type"] = "*";
    const name = rule.branches.length > 1 ? `selection_${i}` : "selection";
    det[name] = sel;
    names.push(name);
  });
  const base = names.length > 1 ? "1 of selection*" : names[0];
  let cond = base;
  for (const name of [...new Set(posFilters)]) cond += ` and ${name}`;
  for (const name of [...new Set(negFilters)]) cond += ` and not ${name}`;
  const aggLines = rule.branches.filter((b) => aggs(b).length);
  const doc: Dict = {
    title: `[${rule.id}] ${rule.title}`,
    id: toUuid(rule.id),
    status: "experimental",
    description: rule.description || rule.title,
    author: registryLabel,
    references: [
      ...rule.stageIds.map((s) => `canonical-registry://${s}`),
      ...rule.controlIds.map((c) => `control://${c}`),
    ],
    logsource: logsourceFor(rule),
    detection: { condition: cond },
    fields: rule.fields,
    falsepositives: falsepositivesFor(rule),
    level: ["informational", "low", "medium", "high", "critical"].includes(rule.severity) ? rule.severity : "medium",
    tags: [...rule.stageIds.map((s) => `chained-ai.${s.toLowerCase()}`), "ai.mcp", "ai.agents"],
  };
  for (const [f, lname] of Object.entries(named)) det[`allowlist_${lname}`] = { [f]: [`@${lname}`] };
  det["condition"] = cond;
  doc["detection"] = det;
  if (aggLines.length) {
    doc["x_chained_ai_aggregation"] = {
      required: true,
      spec: aggLines.map((b) => aggSpec(b)),
      note: "Sigma has no portable aggregation syntax. Implement the threshold as a correlation " +
        "rule (Splunk stats/where, ES|QL STATS, Sentinel summarize/where) or with pySigma's " +
        "transport-agnostic aggregation backend.",
    };
  }
  if (Object.keys(named).length) {
    doc["x_chained_ai_reference_lists"] = Object.fromEntries(Object.values(named).map((n) => [n, "configure as a lookup table"]));
  }
  return dumpYaml(doc);
}

function aggSpecSpl(branch: Branch): [string, string, string, string] {
  const list = aggs(branch);
  if (!list.length) return ["", "", "", ""];
  const stats = list
    .map((a, i0) => {
      const i = i0 + 1;
      const expr = a.distinct ? `dc(${a.field})` : a.fn === "count" ? "count" : `${a.fn}(${a.field})`;
      return `${expr} as ${alias(a, i)}`;
    })
    .join(", ");
  const joiners = branch.having_logic ?? list.slice(1).map(() => "or");
  const conds = list.map((a, i0) => `${alias(a, i0 + 1)} ${a.cmp} ${iv(a.value)}`);
  let wh = conds[0];
  joiners.forEach((j, i) => {
    if (i + 1 < conds.length) wh += ` ${j.toUpperCase()} ${conds[i + 1]}`;
  });
  const span = branch.within_minutes ? `${branch.within_minutes}m` : (branch.bucket ?? "1h").replace("_bucket", "");
  const by = (branch.group_by.join(" ")) || "_time";
  return [stats, wh, span, by];
}

function splExpr(node: unknown): string {
  const n = node as Node;
  if (!n || typeof n !== "object") return "";
  const op = n.op;
  if (op === "and" || op === "or") {
    const joiner = op === "and" ? " AND " : " OR ";
    return n.args!.map((a) => ((a.op === "and" || a.op === "or") ? `(${splExpr(a)})` : splExpr(a))).join(joiner);
  }
  if (op === "const_true") return "";
  if (op === "unknown") return `/* unresolved: ${n.text ?? ""} */`;
  const f = String(n.field ?? "");
  let v = n.value;
  if (op === "isnull") return `NOT ${f}="*" OR isnull(${f})`;
  if (op === "notnull") return "isnotnull(" + f + ")";
  if (op === "in" || op === "notin") {
    const vs = n.values ?? [];
    if (!vs.length) {
      const lname = n.list_name ?? "reference_list";
      const ref = `[| inputlookup ${lname}.csv]`;
      return (op === "in" ? "" : "NOT ") + `${f} IN ${ref}`;
    }
    const lit = "(" + vs.map((x) => `"${x}"`).join(",") + ")";
    return `${f} ${op === "notin" ? "NOT IN" : "IN"} ${lit}`;
  }
  if (op === "like" || op === "nlike") {
    const pat = String(v).replace(/%/g, "");
    return `${f} ${op === "nlike" ? "NOT LIKE" : "LIKE"} "*${pat}*"`;
  }
  if (op === "between" || op === "notbetween") {
    const [lo, hi] = ((v as unknown[]) ?? [0, 0]).slice(0, 2).map(iv);
    const expr = n.func === "hour" || f === "ts"
      ? `strftime(_time,"%H") >= ${lo} AND strftime(_time,"%H") <= ${hi}`
      : `${f} >= ${lo} AND ${f} <= ${hi}`;
    return op === "notbetween" ? `NOT (${expr})` : expr;
  }
  const cmpMap: Record<string, string> = { "=": "=", "!=": "!=", ">": ">", ">=": ">=", "<": "<", "<=": "<=" };
  const cmp = cmpMap[op] ?? "=";
  if (typeof v === "string" && ["true", "false"].includes(v.toLowerCase())) v = v.toLowerCase();
  if (f === "ts") return `(evalHour=${v}) /* adjust to your time field */`;
  if (typeof v === "string") return `${f}${cmp}"${v}"`;
  if (typeof v === "boolean") return `${f}${cmp}${String(v)}`;
  return `${f}${cmp}${iv(v)}`;
}

export function toSpl(rule: Rule, index = "ai_defense"): string {
  const blocks: string[] = [];
  for (const br of rule.branches) {
    const table = br.table || "events";
    const conds = splExpr(br.where);
    let head = `search index=${index} sourcetype="${table}"`;
    if (conds) head += ` (${conds})`;
    const list = aggs(br);
    if (!list.length) {
      const fields = [...new Set(rule.fields)].filter((f) => f !== "ts").slice(0, 8);
      blocks.push(head + "\n| table _time" + (fields.length ? ", " + fields.join(", ") : ""));
      continue;
    }
    const [stats, wh, span] = aggSpecSpl(br);
    const groupCols = (br.group_by.join(", ")) || "_time";
    blocks.push(head + `\n| bucket _time span=${span}` + `\n| stats ${stats} by _time, ${groupCols}` + `\n| where ${wh}`);
  }
  const header = `// ${rule.id} — ${rule.title}  (severity: ${rule.severity})`;
  const notes = ruleNotes(rule);
  return header + "\n" + blocks.join("\n\n") + (notes.length ? "\n\n" + notes.map((n) => `// ${n}`).join("\n") : "");
}

// ---------------------------------------------------------------- ES|QL
const ESQL_CMP: Record<string, string> = { "<": "<", "<=": "<=", ">": ">", ">=": ">=", "=": "==", "!=": "!=" };

function esqlExpr(node: unknown): string {
  const n = node as Node;
  if (!n || typeof n !== "object") return "";
  const op = n.op;
  if (op === "and" || op === "or") {
    const joiner = op === "and" ? " and " : " or ";
    return n.args!.map((a) => ((a.op === "and" || a.op === "or") ? `(${esqlExpr(a)})` : esqlExpr(a))).join(joiner);
  }
  if (op === "const_true") return "true";
  const f = String(n.field ?? "");
  const col = `\`${f}\``;
  if (op === "isnull") return `${col} == null`;
  if (op === "notnull") return `${col} != null`;
  if (op === "in" || op === "notin") {
    const vs = n.values ?? [];
    if (!vs.length) {
      return `/* ${op.toUpperCase()} ${n.list_name ?? "list"}: supply the list */ ` + (op === "in" ? "false" : "true");
    }
    const lit = vs.map((v) => (typeof v === "string" ? `"${v}"` : String(iv(v)))).join(", ");
    return `${col} ${op === "notin" ? "NOT IN" : "IN"} (${lit})`;
  }
  if (op === "like" || op === "nlike") {
    const pat = String(n.value ?? "").replace(/%/g, "");
    return `${col}${op === "nlike" ? " NOT" : ""} LIKE '%${pat}%'`;
  }
  if (op === "between" || op === "notbetween") {
    const [lo, hi] = ((n.value as unknown[]) ?? [0, 0]).slice(0, 2).map(iv);
    const target = n.func === "hour" || f === "ts" ? "DATE_EXTRACT('hour', ts)" : col;
    const expr = `${target} BETWEEN ${lo} AND ${hi}`;
    return op === "notbetween" ? `NOT (${expr})` : expr;
  }
  return `${col} ${ESQL_CMP[op] ?? "=="} ${esqlLit(n.value)}`;
}

function esqlLit(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return String(v);
  if (typeof v === "number") return String(iv(v));
  return `"${String(v).replace(/"/g, '\\"')}"`;
}

export function toEsql(rule: Rule): string {
  const blocks: string[] = [];
  for (const br of rule.branches) {
    const table = br.table || "events";
    const lines = [`FROM ${table}-*`];
    const where = esqlExpr(br.where);
    if (where && where !== "true") lines.push("WHERE " + where);
    const list = aggs(br);
    if (list.length) {
      const exprs = list.map((a, i0) => {
        const i = i0 + 1;
        const fn = a.fn === "count" ? "COUNT" : a.fn.toUpperCase();
        const rhs = a.distinct ? `COUNT_DISTINCT(\`${a.field}\`)` : a.field === "*" ? "COUNT()" : `${fn}(\`${a.field}\`)`;
        return `\`${alias(a, i)}\` = ${rhs}`;
      });
      const by = (br.group_by.map((g) => `\`${g}\``).join(", ")) || "DATASET_INFO";
      lines.push("STATS " + exprs.join(", ") + (br.group_by.length ? ` BY ${by}` : ""));
      const joiners = br.having_logic ?? list.slice(1).map(() => "and");
      const conds = list.map((a, i0) => `\`${alias(a, i0 + 1)}\` ${ESQL_CMP[a.cmp] ?? "=="} ${esqlLit(a.value)}`);
      let wh = conds[0];
      joiners.forEach((j, i) => {
        if (i + 1 < conds.length) wh += (j === "or" ? " or " : " and ") + conds[i + 1];
      });
      lines.push("WHERE " + wh);
    }
    lines.push("LIMIT 200");
    blocks.push(lines.join("\n| "));
  }
  const header = `// ${rule.id} — ${rule.title}  (severity: ${rule.severity})`;
  const notes = ruleNotes(rule);
  return header + "\n\n" + blocks.join("\n\n") + (notes.length ? "\n\n" + notes.map((n) => `// ${n}`).join("\n") : "");
}

// ---------------------------------------------------------------- KQL
function kqlTable(name: string): string {
  if (!name) return "GenericData";
  const parts = name.split(/[_\s-]+/);
  const camel = parts.filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  return camel.endsWith("Events") ? camel : camel + "Events";
}

function kqlExpr(node: unknown): string {
  const n = node as Node;
  if (!n || typeof n !== "object") return "";
  const op = n.op;
  if (op === "and" || op === "or") {
    const joiner = op === "and" ? " and " : " or ";
    return n.args!.map((a) => ((a.op === "and" || a.op === "or") ? `(${kqlExpr(a)})` : kqlExpr(a))).join(joiner);
  }
  if (op === "const_true" || op === "unknown") return "";
  const f = String(n.field ?? "");
  const col = /^[A-Za-z_][A-Za-z0-9_]*$/.test(f) ? f : `['${f}']`;
  if (op === "isnull") return `isempty(${col}) or isnull(${col})`;
  if (op === "notnull") return `isnotempty(${col}) and isnotnull(${col})`;
  if (op === "in" || op === "notin") {
    const vs = n.values ?? [];
    if (!vs.length) {
      return op === "notin"
        ? `${col} !in (dynamic[@'${n.list_name}'])`
        : `${col} in (dynamic[@'${n.list_name}'])`;
    }
    const lit = vs.map(pyrepr).join(", ");
    return `${col} ${op === "notin" ? "!in" : "in"} (${lit})`;
  }
  if (op === "like" || op === "nlike") {
    const pat = String(n.value ?? "").replace(/%/g, "");
    return `${col} ${op === "nlike" ? "!contains" : "contains"} '${pat}'`;
  }
  if (op === "between" || op === "notbetween") {
    const [lo, hi] = ((n.value as unknown[]) ?? [0, 0]).slice(0, 2).map(iv);
    const target = n.func === "hour" || f === "ts" ? `hourofdatetime(${col})` : col;
    const expr = `${target} between (${lo}..${hi})`;
    return op === "notbetween" ? `not(${expr})` : expr;
  }
  const cmpMap: Record<string, string> = { "=": "==", "!=": "!=", ">": ">", ">=": ">=", "<": "<", "<=": "<=" };
  const cmp = cmpMap[op] ?? "==";
  let v = n.value;
  if (typeof v === "string" && ["true", "false"].includes(v.toLowerCase())) v = v.toLowerCase() === "true";
  if (typeof v === "boolean") return `${col} ${cmp} ${v ? "true()" : "false()"}`;
  return `${col} ${cmp} ${pyrepr(v)}`;
}

export function toKql(rule: Rule): string {
  const blocks: string[] = [];
  for (const br of rule.branches) {
    const table = kqlTable(br.table);
    const lines = [table];
    const conds = kqlExpr(br.where);
    if (conds) lines.push("where " + conds);
    const list = aggs(br);
    if (list.length) {
      const span = br.within_minutes ? `${br.within_minutes}m` : (br.bucket ?? "1h").replace("_bucket", "");
      const inner = list.map((a, i0) => {
        const i = i0 + 1;
        let expr: string;
        if (a.fn === "count" && !a.distinct) expr = "count()";
        else if (a.distinct) expr = `dcount(${a.field})`;
        else expr = `${a.fn}(${a.field})`;
        return `${alias(a, i)} = ${expr}`;
      });
      const by = br.group_by.join(", ");
      lines.push("summarize " + inner.join(", ") + " by bin(EventTime, " + span + ")");
      if (by) lines[lines.length - 1] += ", " + by;
      const joiners = br.having_logic ?? list.slice(1).map(() => "or");
      const conds2 = list.map((a, i0) => `${alias(a, i0 + 1)} ${a.cmp.replace("=", "=")} ${g6(a.value)}`);
      let wh = conds2[0];
      joiners.forEach((j, i) => {
        if (i + 1 < conds2.length) wh += ` ${j} ${conds2[i + 1]}`;
      });
      lines.push("where " + wh);
    } else {
      const project = [...new Set(rule.fields)].filter((f) => f !== "ts").slice(0, 8);
      lines.push("project EventTime, " + project.join(", "));
    }
    blocks.push(lines.join("\n| "));
  }
  const header = `// ${rule.id} — ${rule.title}  (severity: ${rule.severity})`;
  const notes = ruleNotes(rule);
  return header + "\n\n" + blocks.join("\n\n") + (notes.length ? "\n\n" + notes.map((n) => `// ${n}`).join("\n") : "");
}

export function ruleNotes(rule: Rule): string[] {
  const notes: string[] = [];
  if (rule.named_lists.length) {
    notes.push("Named reference lists must be supplied by you: " + rule.named_lists.join(", ") +
      " (treated as empty = allow all until configured).");
  }
  for (const [src, missing] of Object.entries(rule.field_gaps)) {
    notes.push(`${src} schema has no ${missing.join(", ")} — add the field to telemetry or drop the predicate.`);
  }
  if (rule.branches.some((b) => aggs(b).length)) {
    notes.push("Thresholds/windows are encoded; re-check the bucket against your data retention.");
  }
  if (!rule.ok) notes.push("Source logic did not fully parse; review before shipping: " + rule.issues.join("; "));
  return notes;
}

export function render(rule: Rule, dialect: string, registryLabel = "Chained AI & Enterprise Defense"): string {
  if (dialect === "sigma") return toSigma(rule, registryLabel);
  if (dialect === "spl") return toSpl(rule);
  if (dialect === "esql") return toEsql(rule);
  if (dialect === "kql") return toKql(rule);
  if (dialect === "canonical") {
    const { logic: _drop, ...rest } = rule;
    return JSON.stringify(rest, null, 2);
  }
  throw new Error(`unknown dialect ${dialect}`);
}

export const EXT: Record<string, string> = { sigma: "yml", spl: "spl", esql: "esql", kql: "kql" };

export function rulePublic(r: Rule): Dict {
  const { branches, ...rest } = r as Rule & Dict;
  return {
    ...rest,
    branch_count: branches.length,
    aggregations: branches.flatMap((b) => aggs(b)).length
      ? branches.filter((b) => aggs(b).length).map((b) => ({ spec: aggSpec(b) }))
      : [],
  };
}

export function factory(detections: Detection[], telemetryEvents: TelemetryEvent[]): { rules: Rule[]; summary: Dict } {
  const rules = detections.map((d) => buildRule(d, telemetryEvents));
  const parsedOk = rules.filter((r) => r.ok).length;
  const gaps = rules.flatMap((r) => Object.entries(r.field_gaps).map(([s, f]) => ({ ruleId: r.id, source: s, missingFields: f })));
  return {
    rules,
    summary: {
      rules: rules.length,
      parsed: parsedOk,
      unparsed: rules.length - parsedOk,
      with_aggregation: rules.filter((r) => r.branches.some((br) => br.having.some((a) => !a.implicit))).length,
      named_lists: [...new Set(rules.flatMap((r) => r.named_lists))].sort(),
      field_gaps: gaps,
    },
  };
}
