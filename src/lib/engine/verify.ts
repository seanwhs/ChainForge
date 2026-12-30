/**
 * Telemetry proof engine — does each generated rule actually fire?
 * Faithful port of chainforge/verify.py.
 */
import type { Node, Branch } from "./rulelogic";

export type Event = Record<string, unknown>;

export function scenarioOf(event: Event): string | null {
  const m = /^corr-s(\d+)-/.exec(String(event["correlation_id"] ?? ""));
  return m ? `TSCEN-${String(parseInt(m[1], 10)).padStart(3, "0")}` : null;
}

export function isAttack(event: Event): boolean {
  return scenarioOf(event) !== null;
}

function val(event: Event, field: string): unknown {
  if (field in event) return event[field];
  const lowered: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(event)) lowered[k.toLowerCase()] = v;
  return lowered[field.toLowerCase()] ?? null;
}

function numOf(v: unknown): number | null {
  if (v === null || v === undefined || typeof v === "boolean") return typeof v === "boolean" ? (v ? 1 : 0) : null;
  const f = Number(v);
  return Number.isFinite(f) ? f : null;
}

function norm(v: unknown): unknown {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.trim();
    if (s.toLowerCase() === "true") return true;
    if (s.toLowerCase() === "false") return false;
    return s;
  }
  return v;
}

function cmp(actual: unknown, op: string, expected: unknown): boolean {
  if (op === "=" || op === "==") return norm(actual) === norm(expected);
  if (op === "!=") return norm(actual) !== norm(expected);
  const a = numOf(actual), b = numOf(expected);
  if (a === null || b === null) return false;
  switch (op) {
    case ">": return a > b;
    case ">=": return a >= b;
    case "<": return a < b;
    case "<=": return a <= b;
    default: return false;
  }
}

export function evalNode(node: Node, event: Event, lists: Record<string, string[]>): boolean {
  const op = node.op;
  if (op === "const_true") return true;
  if (op === "and") return node.args!.every((a) => evalNode(a, event, lists));
  if (op === "or") return node.args!.some((a) => evalNode(a, event, lists));
  if (op === "not") return !evalNode(node.args![0], event, lists);
  const f = String(node.field ?? "");
  const v = val(event, f);
  if (op === "isnull") return v === null || v === "" || v === "null";
  if (op === "notnull") return !(v === null || v === "" || v === "null");
  if (op === "in" || op === "notin") {
    const allowed = [...(node.values ?? []), ...((lists as Record<string, unknown>)[node.list_name ?? ""] as string[] ?? [])];
    let hit = false;
    if (allowed.length) {
      hit = allowed.some((a) => norm(a) === norm(v)) ||
        (typeof v === "number" && allowed.some((a) => numOf(a) === v));
    }
    return op === "in" ? hit : !hit;
  }
  if (op === "like" || op === "nlike") {
    const pat = String(node.value ?? "").replace(/%/g, "").toLowerCase();
    const text = String(v ?? "").toLowerCase();
    const hit = (pat.includes("*") && pat.split("*").every((seg) => seg && text.includes(seg))) || text.includes(pat);
    return op === "like" ? hit : !hit;
  }
  if (op === "between" || op === "notbetween" || op === "not_between") {
    const [lo, hi] = ((node.value as unknown[]) ?? [0, 0]).slice(0, 2);
    let target: unknown = v;
    if (f === "ts" || node.func === "hour") target = hourOf(v);
    const n = numOf(target), a = numOf(lo), b = numOf(hi);
    if (n === null || a === null || b === null) return false;
    const inside = a <= n && n <= b;
    return op.startsWith("between") ? inside : !inside;
  }
  return cmp(v, op, node.value);
}

export function hourOf(ts: unknown): number | null {
  if (!ts) return null;
  const d = new Date(String(ts));
  if (Number.isNaN(d.getTime())) return null;
  return d.getUTCHours() + d.getUTCMinutes() / 60.0;
}

export function bucketMinutes(br: Branch): number {
  const m = /(\d+)([hdwm])/.exec(String(br.bucket ?? "1h"));
  if (!m) return br.within_minutes ?? 60;
  const n = parseInt(m[1], 10);
  return n * { m: 1, h: 60, d: 1440, w: 10080 }[m[2] as "m" | "h" | "d" | "w"]!;
}

function eventTs(event: Event): number {
  const t = event["ts"];
  if (!t) return 0;
  const d = new Date(String(t));
  return Number.isNaN(d.getTime()) ? 0 : d.getTime() / 1000;
}

export interface AggRow {
  fn: string; field: string; distinct: boolean; cmp: string; value: unknown; implicit?: boolean;
}

function observed(agg: AggRow, events: Event[]): number {
  if (agg.fn === "count") {
    if (agg.distinct) return new Set(events.map((e) => String(val(e, agg.field)))).size;
    return events.length;
  }
  const nums = events.map((e) => numOf(val(e, agg.field)) ?? 0);
  const sum = nums.reduce((a, b) => a + b, 0);
  if (agg.fn === "sum") return sum;
  if (agg.fn === "max") return nums.length ? Math.max(...nums) : 0;
  if (agg.fn === "min") return nums.length ? Math.min(...nums) : 0;
  return nums.length ? sum / nums.length : 0; // avg
}

function windowMatch(evs: Event[], agg: AggRow, win: number): Event[] {
  const cmpOp = agg.cmp ?? ">=";
  const thrRaw = numOf(agg.value) ?? 1;
  const thr = Number.isInteger(thrRaw) ? Math.round(thrRaw) : thrRaw;
  const value = (chunk: Event[]): number => {
    if (agg.fn === "count") {
      if (agg.distinct) return new Set(chunk.map((e) => String(val(e, agg.field)))).size;
      return chunk.length;
    }
    return observed(agg, chunk);
  };
  const out: Event[] = [];
  for (let i = 0; i < evs.length; i++) {
    const t0 = eventTs(evs[i]);
    const chunk = evs.slice(i).filter((e) => eventTs(e) <= t0 + (win || 3600));
    if (!chunk.length) continue;
    const v = value(chunk);
    if (cmp(v, cmpOp, thr)) {
      out.push(...chunk);
      break;
    }
  }
  return out;
}

export interface GroupRow {
  group: Record<string, unknown>;
  agg: AggRow;
  observed: number;
  events: string[];
}

export function branchHits(
  rule: { sources: string[] },
  branch: Branch,
  events: Event[],
  lists: Record<string, string[]>,
): [Event[], GroupRow[]] {
  const srcs = new Set(rule.sources ?? []);
  const pool = srcs.size ? events.filter((e) => srcs.has(String(e["event_type"]))) : events;
  const where = branch.where ?? ({ op: "const_true" } as Node);
  const matched = pool.filter((e) => evalNode(where, e, lists));
  const aggsList = branch.having.filter((a) => !a.implicit);
  const groups: GroupRow[] = [];
  if (!aggsList.length) return [matched, groups];
  const keys = branch.group_by ?? [];
  const joiners = branch.having_logic ?? aggsList.slice(1).map(() => "or");
  const win = bucketMinutes(branch) * 60;
  const buckets = new Map<string, Event[]>();
  for (const e of matched) {
    const tup = keys.map((k) => String(val(e, k)));
    const key = JSON.stringify(tup);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(e);
  }
  const kept = new Set<string>();
  for (const [key, evs0] of buckets) {
    const evs = [...evs0].sort((a, b) => eventTs(a) - eventTs(b));
    const tup = JSON.parse(key) as string[];
    const outcomes = aggsList.map((agg) => windowMatch(evs, agg, win).length > 0);
    if (!outcomes.some(Boolean)) continue;
    let combined = outcomes[0];
    joiners.forEach((j, i) => {
      const nxt = i + 1 < outcomes.length ? outcomes[i + 1] : true;
      combined = j === "or" ? combined || nxt : combined && nxt;
    });
    if (!combined) continue;
    aggsList.forEach((agg, i) => {
      if (!outcomes[i]) return;
      const selected = windowMatch(evs, agg, win);
      for (const e of selected) kept.add(String(e["event_id"]));
      const groupObj: Record<string, unknown> = {};
      keys.forEach((k, ki) => (groupObj[k] = tup[ki]));
      groups.push({
        group: groupObj,
        agg,
        observed: observed(agg, selected),
        events: selected.map((e) => String(e["event_id"])),
      });
    });
  }
  if (kept.size) return [matched.filter((e) => kept.has(String(e["event_id"]))), groups];
  return [[], groups];
}

export interface VerifyRuleResult {
  ruleId: string;
  title?: string;
  severity: string;
  sources: string[];
  status: "proven" | "noisy" | "unproven";
  hits_total: number;
  hits_attack: number;
  hits_baseline: number;
  precision: number;
  scenarios_proven: string[];
  groups: GroupRow[];
  per_table: Record<string, number>;
  example_events: Event[];
  sample_baseline_hits: string[];
  issues: string[];
  field_gaps: Record<string, string[]>;
}

export function verifyRule(
  rule: { id: string; title?: string; severity: string; sources: string[]; branches: Branch[]; issues: string[]; field_gaps: Record<string, string[]> },
  events: Event[],
  lists: Record<string, string[]> = {},
): VerifyRuleResult {
  const attack = events.filter(isAttack);
  const baseline = events.filter((e) => !isAttack(e) && e["event_type"] !== "TELEM-014");
  const matchedEvs: Event[] = [];
  const groups: GroupRow[] = [];
  const perSource: Record<string, number> = {};
  for (const br of rule.branches) {
    const [m, g] = branchHits({ sources: rule.sources }, br, events, lists);
    perSource[br.table || "any"] = m.length;
    matchedEvs.push(...m);
    groups.push(...g);
  }
  const seen = new Set<string>();
  const uniq: Event[] = [];
  for (const e of matchedEvs) {
    const id = String(e["event_id"]);
    if (seen.has(id)) continue;
    seen.add(id);
    uniq.push(e);
  }
  const tp = uniq.filter(isAttack);
  const fp = uniq.filter((e) => !isAttack(e));
  const scenarios = [...new Set(tp.map(scenarioOf).filter(Boolean) as string[])].sort();
  const status: VerifyRuleResult["status"] = !tp.length ? "unproven" : fp.length > tp.length ? "noisy" : "proven";
  return {
    ruleId: rule.id,
    title: rule.title,
    severity: rule.severity,
    sources: rule.sources,
    status,
    hits_total: uniq.length,
    hits_attack: tp.length,
    hits_baseline: fp.length,
    precision: uniq.length ? Math.round((100 * tp.length) / uniq.length * 10) / 10 : 0.0,
    scenarios_proven: scenarios,
    groups: groups.slice(0, 6),
    per_table: perSource,
    example_events: uniq.slice(0, 4).map((e) => {
      const trimmed: Event = { ts: e["ts"], event_type: e["event_type"], correlation_id: e["correlation_id"] };
      let n = 0;
      for (const [k, v] of Object.entries(e)) {
        if (n >= 8) break;
        if (k === "event_id" || k === "ts") continue;
        trimmed[k] = v;
        n += 1;
      }
      return trimmed;
    }),
    sample_baseline_hits: fp.slice(0, 4).map((e) => String(e["event_id"])),
    issues: rule.issues,
    field_gaps: rule.field_gaps,
  };
}

export interface CrosscheckRow {
  ruleId: string | null;
  correlation_id?: unknown;
  engine_status: string;
  engine_hits_attack: number;
  agrees: boolean;
  curated_summary?: unknown;
}

export function verifyAll(
  rules: Array<Parameters<typeof verifyRule>[0]>,
  events: Event[],
  lists: Record<string, string[]> = {},
): { results: VerifyRuleResult[]; crosscheck: CrosscheckRow[]; summary: Record<string, unknown> } {
  const results = rules.map((r) => verifyRule(r, events, lists));
  const byId = new Map(results.map((r) => [r.ruleId, r]));
  const curated = events.filter((e) => e["event_type"] === "TELEM-014");
  const cross: CrosscheckRow[] = curated.map((a) => {
    const rid = (a["rule"] as string) ?? null;
    const res = rid ? byId.get(rid) : undefined;
    return {
      ruleId: rid,
      correlation_id: a["correlation_id"],
      engine_status: res ? res.status : "rule missing",
      engine_hits_attack: res ? res.hits_attack : 0,
      agrees: Boolean(res && res.hits_attack > 0),
      curated_summary: a["summary"],
    };
  });
  return {
    results,
    crosscheck: cross,
    summary: {
      events: events.length,
      attack_events: events.filter(isAttack).length,
      baseline_events: events.filter((e) => !isAttack(e) && e["event_type"] !== "TELEM-014").length,
      rules: results.length,
      proven: results.filter((r) => r.status === "proven").length,
      noisy: results.filter((r) => r.status === "noisy").length,
      unproven: results.filter((r) => r.status === "unproven").map((r) => r.ruleId),
      crosscheck_agreement: cross.filter((c) => c.agrees).length,
      crosscheck_total: cross.length,
    },
  };
}

export function uncoveredInventory(events: Event[], rules: Array<{ sources: string[] }>): Record<string, unknown> {
  const covered = new Set(rules.flatMap((r) => r.sources));
  const seen = new Map<string, number>();
  for (const e of events) {
    const t = String(e["event_type"] ?? "");
    seen.set(t, (seen.get(t) ?? 0) + 1);
  }
  const gaps = [...seen.entries()].sort().filter(([t]) => !covered.has(t)).map(([event_type, count]) => ({ event_type, count }));
  const scenarios = new Map<string, number>();
  for (const e of events) {
    const s = scenarioOf(e);
    if (s) scenarios.set(s, (scenarios.get(s) ?? 0) + 1);
  }
  return {
    uncovered_event_types: gaps,
    scenario_event_counts: Object.fromEntries([...scenarios.entries()].sort()),
  };
}
