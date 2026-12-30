/**
 * Detection-logic parser: the registry's SQL-ish DSL -> predicate AST.
 * Faithful port of chainforge/rulelogic.py.
 */

export type Tok = [kind: string, val: string];

const TOKEN_SOURCE = String.raw`\s*(?:` +
  String.raw`(?<str>'[^']*'|"[^"]*")` + "|" +
  String.raw`(?<dur>\d+[smhd](?:_bucket)?)` + "|" +
  String.raw`(?<num>-?\d+(?:\.\d+)?)` + "|" +
  String.raw`(?<op><=|>=|!=|<>|=|<|>)` + "|" +
  String.raw`(?<paren>[()])` + "|" +
  String.raw`(?<comma>,)` + "|" +
  String.raw`(?<star>\*)` + "|" +
  String.raw`(?<word>[A-Za-z_][A-Za-z0-9_.]*)` +
  ")";
const TOKEN = new RegExp(TOKEN_SOURCE, "y");

const KEYWORDS = new Set([
  "SELECT", "FROM", "WHERE", "GROUP", "BY", "HAVING", "WITHIN", "AND", "OR", "NOT",
  "IN", "IS", "NULL", "LIKE", "BETWEEN", "UNION", "DISTINCT", "AS", "COUNT", "SUM",
  "MAX", "MIN", "AVG",
]);

export function tokenize(sql: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < sql.length) {
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(sql);
    if (!m || m.index !== i) {
      i += 1;
      continue;
    }
    const groups = m.groups!;
    const kind = Object.keys(groups).find((k) => groups[k] !== undefined)!;
    const val = groups[kind];
    if (kind === "word" && KEYWORDS.has(val.toUpperCase())) {
      out.push(["kw", val.toUpperCase()]);
    } else {
      out.push([kind, val]);
    }
    i = TOKEN.lastIndex;
  }
  return out;
}

export class Cursor {
  toks: Tok[];
  i = 0;
  constructor(toks: Tok[]) {
    this.toks = toks;
  }
  peek(k = 0): Tok {
    return this.i + k < this.toks.length ? this.toks[this.i + k] : ["eof", ""];
  }
  take(): Tok {
    const t = this.peek();
    this.i += 1;
    return t;
  }
  isKw(kw: string, k = 0): boolean {
    const t = this.peek(k);
    return (t[0] === "kw" && t[1] === kw) || (t[0] === "word" && t[1].toUpperCase() === kw);
  }
  eatKw(kw: string): boolean {
    if (this.isKw(kw)) {
      this.take();
      return true;
    }
    return false;
  }
  until(...kws: string[]): Tok[] {
    const out: Tok[] = [];
    const stopAny = kws.length === 0;
    while (this.peek()[0] !== "eof") {
      const t = this.peek();
      if (t[0] === "kw" && (stopAny || kws.includes(t[1]))) break;
      out.push(this.take());
    }
    return out;
  }
}

export function literal(tok: Tok): unknown {
  const [kind, val] = tok;
  if (kind === "str") return val.slice(1, -1);
  if (kind === "num") return val.includes(".") ? parseFloat(val) : parseInt(val, 10);
  if (val.toUpperCase() === "NULL") return null;
  if (val.toUpperCase() === "TRUE") return true;
  if (val.toUpperCase() === "FALSE") return false;
  return val;
}

export interface Node extends Record<string, unknown> {
  op: string;
  args?: Node[];
  field?: string;
  value?: unknown;
  values?: unknown[];
  func?: string;
  named_list?: boolean;
  list_name?: string;
  assumption?: string;
  text?: string;
}

export function parseExpression(cur: Cursor): Node {
  const terms: Node[] = [parseAnd(cur)];
  while (cur.isKw("OR")) {
    cur.take();
    terms.push(parseAnd(cur));
  }
  return terms.length === 1 ? terms[0] : { op: "or", args: terms };
}

export function parseAnd(cur: Cursor): Node {
  const factors: Node[] = [];
  for (;;) {
    if (cur.isKw("NOT")) {
      cur.take();
      const inner = parsePrimary(cur);
      factors.push({ op: "not", args: [inner] } as Node);
    } else {
      factors.push(parsePrimary(cur));
    }
    if (cur.i >= cur.toks.length || cur.peek()[0] === "eof") break;
    if (cur.isKw("AND")) {
      cur.take();
      continue;
    }
    break;
  }
  if (!factors.length) return { op: "const_true" } as Node;
  return factors.length === 1 ? factors[0] : { op: "and", args: factors };
}

function negOp(op: string): string {
  const m: Record<string, string> = { "=": "!=", "!=": "=", ">": "<=", "<": ">=", ">=": "<", "<=": ">" };
  return m[op] ?? "unknown";
}

function num(v: unknown): number | string {
  const f = parseFloat(String(v));
  return Number.isNaN(f) ? (v as string) : f;
}

function collectAtom(cur: Cursor): { field: string; func?: string } | null {
  const t = cur.peek();
  if (!(t[0] === "word" || t[0] === "str" || t[0] === "dur")) return null;
  const [, name0] = cur.take();
  const name = name0;
  if (cur.peek()[0] === "paren" && cur.peek()[1] === "(") {
    cur.take();
    const args: string[] = [];
    while (cur.peek()[0] !== "eof" && !(cur.peek()[0] === "paren" && cur.peek()[1] === ")")) {
      const a = cur.take();
      if (a[0] === "star" || a[1].toUpperCase() === "DISTINCT" || a[1] === ",") continue;
      args.push(a[1]);
    }
    if (cur.peek()[0] === "paren" && cur.peek()[1] === ")") cur.take();
    return { field: args.join(",") || "*", func: name.toLowerCase() };
  }
  if (["and", "or", "within", "group", "having", "select", "from", "where"].includes(name.toLowerCase())) {
    return null;
  }
  return { field: name };
}

function parseList(cur: Cursor): unknown[] {
  const items: unknown[] = [];
  let depth = 1;
  while (cur.peek()[0] !== "eof") {
    const t = cur.peek();
    if (t[0] === "paren" && t[1] === "(") {
      depth += 1;
      cur.take();
      continue;
    }
    if (t[0] === "paren" && t[1] === ")") {
      depth -= 1;
      cur.take();
      if (depth === 0) break;
      continue;
    }
    if (t[0] === "comma") {
      cur.take();
      continue;
    }
    items.push(literal(cur.take()));
  }
  return items;
}

function renderNode(node: { text?: string } | null): string {
  if (!node) return "";
  if (node && typeof node === "object" && node.text) return node.text;
  return String(node);
}

export function parsePrimary(cur: Cursor): Node {
  if (cur.peek()[0] === "paren" && cur.peek()[1] === "(") {
    cur.take();
    const inner = parseExpression(cur);
    if (cur.peek()[0] === "paren" && cur.peek()[1] === ")") cur.take();
    return inner;
  }
  const start = cur.i;
  const lhs = collectAtom(cur);
  if (!lhs || cur.peek()[0] === "eof") {
    cur.i = start;
    return { op: "unknown", text: renderNode(lhs as never) } as Node;
  }
  const [kind, val] = cur.peek();
  let neg = false;
  if (cur.eatKw("NOT")) neg = true;
  if (cur.eatKw("IN")) {
    if (cur.peek()[0] === "paren" && cur.peek()[1] === "(") {
      cur.take();
      const items = parseList(cur);
      return {
        op: neg ? "notin" : "in", field: lhs.field, values: items, named_list: false,
      } as Node;
    }
    let name = "";
    const p = cur.peek();
    if (p[0] === "word" || p[0] === "str" || p[0] === "kw") name = cur.take()[1];
    return {
      op: neg ? "notin" : "in", field: lhs.field, values: [], named_list: true, list_name: name,
      assumption: `'${name}' is a named list; supply it in data/lists.json (empty list = allow all)`,
    } as Node;
  }
  if (cur.eatKw("BETWEEN")) {
    const lo = num(cur.take()[1]);
    cur.eatKw("AND");
    const hi = num(cur.take()[1]);
    return { op: neg ? "notbetween" : "between", field: lhs.field, value: [lo, hi] } as Node;
  }
  if (cur.eatKw("LIKE")) {
    return { op: neg ? "nlike" : "like", field: lhs.field, value: cur.take()[1].replace(/^['"]|['"]$/g, "") } as Node;
  }
  if (cur.eatKw("IS")) {
    const neg2 = cur.eatKw("NOT");
    cur.take(); // NULL
    return { op: neg2 ? "notnull" : "isnull", field: lhs.field } as Node;
  }
  if (kind === "op") {
    cur.take();
    const rhs = cur.take();
    return {
      op: neg ? negOp(val) : val, field: lhs.field, value: literal(rhs), func: lhs.func,
    } as Node;
  }
  cur.i = start;
  const text = cur.until("AND", "OR", "HAVING", "GROUP", "WITHIN")
    .map((t) => t[1]).join(" ");
  return { op: "unknown", text } as Node;
}

export interface Branch {
  select: string[];
  table: string;
  where: Node;
  group_by: string[];
  bucket: string | null;
  having: Agg[];
  having_logic?: string[];
  having_note?: string;
  within_minutes: number | null;
}

export interface Agg {
  fn: string;
  field: string;
  distinct: boolean;
  cmp: string;
  value: unknown;
  implicit?: boolean;
}

export function parseSelect(body: string): Branch {
  const trimmed = body.trim().replace(/^\(+/, "").replace(/\)+$/, "");
  const cur = new Cursor(tokenize(trimmed));
  if (!cur.eatKw("SELECT")) throw new Error("branch does not start with SELECT");
  const selectToks = cur.until("FROM");
  const branch: Branch = {
    select: selectToks.filter((t) => (t[0] === "word" || t[0] === "str") && t[1].toUpperCase() !== "AS").map((t) => t[1]),
    table: "",
    where: { op: "const_true" } as Node,
    group_by: [],
    bucket: null,
    having: [],
    within_minutes: null,
  };
  if (cur.eatKw("FROM")) {
    const t = cur.peek();
    if (t[0] === "word" || t[0] === "str") branch.table = cur.take()[1];
  }
  if (cur.eatKw("WHERE")) {
    const exprToks = cur.until("GROUP", "HAVING", "WITHIN", "UNION");
    branch.where = parseExpression(new Cursor(exprToks));
  }
  if (cur.eatKw("GROUP")) {
    cur.eatKw("BY");
    for (const t of cur.until("HAVING", "WITHIN", "UNION")) {
      if (t[0] === "comma") continue;
      const v = t[1];
      if (/^\d+[hdwm]_?bucket$/i.test(v.toLowerCase())) {
        branch.bucket = v.toLowerCase();
      } else if (v.toUpperCase() !== "AS" && !v.startsWith("(")) {
        branch.group_by.push(v);
      }
    }
  }
  if (cur.eatKw("HAVING")) {
    const aggToks = cur.until("WITHIN", "UNION");
    const [aggs, logic] = parseAggregates(aggToks);
    branch.having = aggs;
    branch.having_logic = logic;
  }
  if (cur.eatKw("WITHIN")) {
    let n = "";
    let unit = "m";
    const p = cur.peek();
    if (p[0] === "num" || p[0] === "dur") {
      const raw = cur.take()[1];
      const m = /(\d+)([smhd])?(_bucket)?/.exec(raw.toLowerCase());
      if (m) {
        n = m[1];
        unit = m[2] || "m";
      }
    }
    const q = cur.peek();
    if ((q[0] === "word" || q[0] === "kw") && ["s", "m", "h", "d"].includes(q[1].toLowerCase())) {
      unit = cur.take()[1].toLowerCase();
    }
    if (n) branch.within_minutes = withinToMinutes(n + unit);
  }
  return branch;
}

export function parseAggregates(toks: Tok[]): [Agg[], string[]] {
  const out: Agg[] = [];
  const logic: string[] = [];
  let i = 0;
  while (i < toks.length) {
    const [kind, val] = toks[i];
    if ((kind === "word" || kind === "kw") && ["COUNT", "SUM", "MAX", "MIN", "AVG"].includes(val.toUpperCase())) {
      const fn = val.toLowerCase();
      let distinct = false;
      let field = "*";
      i += 1;
      if (i < toks.length && toks[i][0] === "paren" && toks[i][1] === "(") {
        i += 1;
        while (i < toks.length && !(toks[i][0] === "paren" && toks[i][1] === ")")) {
          const [k2, v2] = toks[i];
          if (v2.toUpperCase() === "DISTINCT") distinct = true;
          else if ((k2 === "word" || k2 === "str" || k2 === "dur") && v2 !== ",") field = v2;
          i += 1;
        }
        i += 1;
      }
      let cmp = "=";
      if (i < toks.length && toks[i][0] === "op") {
        cmp = toks[i][1];
        i += 1;
      }
      let value: unknown = null;
      if (i < toks.length) {
        value = num(toks[i][1]);
        i += 1;
      }
      out.push({ fn, field, distinct, cmp, value });
      continue;
    }
    if (kind === "kw" && (val === "AND" || val === "OR")) logic.push(val.toLowerCase());
    i += 1;
  }
  if (!out.length) {
    return [[{ fn: "count", field: "*", distinct: false, cmp: ">=", value: 1, implicit: true }], logic];
  }
  return [out, logic];
}

export function withinToMinutes(v: unknown): number | null {
  const m = /(\d+)\s*([smhd])?/.exec(String(v ?? "").trim().toLowerCase());
  if (!m) return null;
  const n = parseInt(m[1], 10);
  const unit = m[2] || "m";
  if (unit === "s") return Math.max(1, Math.round(n / 60));
  return n * { m: 1, h: 60, d: 1440 }[unit as "m" | "h" | "d"]!;
}

export interface ParsedLogic {
  id: string;
  title?: string;
  sources: string[];
  tables: string[];
  branches: Branch[];
  issues: string[];
  ok: boolean;
  stageIds: string[];
  controlIds: string[];
  hypothesis?: string;
  named_lists: string[];
}

function walkNamedLists(node: unknown, acc: string[] = []): string[] {
  const n = node as Node;
  if (!n || typeof n !== "object") return acc;
  if (n.op === "notin" && n.named_list) {
    acc.push(n.field + " NOT IN " + (n.values ?? []).map((v) => String(v)).join("/"));
  }
  for (const child of n.args ?? []) walkNamedLists(child, acc);
  return acc;
}

export function parseLogic(detection: Record<string, unknown>): ParsedLogic {
  const logic = (detection["logic"] as string) || "";
  const result: ParsedLogic = {
    id: detection["id"] as string,
    title: detection["title"] as string | undefined,
    sources: (detection["logSources"] as string[]) || [],
    tables: [],
    branches: [],
    issues: [],
    ok: true,
    stageIds: (detection["stageIds"] as string[]) || [],
    controlIds: (detection["controlIds"] as string[]) || [],
    hypothesis: detection["hypothesis"] as string | undefined,
    named_lists: [],
  };
  for (const part0 of logic.split(/\bUNION\b/i)) {
    const part = part0.trim();
    if (!part) continue;
    try {
      const br = parseSelect(part);
      result.branches.push(br);
      if (br.table) result.tables.push(br.table);
      if (br.having.some((a) => a.implicit)) {
        br.having_note = "no HAVING clause in source logic — assumed any matching event counts";
      }
    } catch (exc) {
      result.issues.push(`${(exc as Error).message}: ${part.slice(0, 80)}`);
      result.ok = false;
    }
  }
  if (!result.branches.length) {
    result.ok = false;
    result.issues.push("no parsable branch found");
  }
  result.named_lists = [...new Set(result.branches.flatMap((br) => walkNamedLists(br.where)))].sort();
  return result;
}
