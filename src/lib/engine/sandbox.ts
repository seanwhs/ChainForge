/**
 * Rule sandbox — evaluate one or a few events against the rule factory and
 * explain, clause by clause, why each rule fires or stays silent.
 *
 * The proof engine (verify.ts) answers "does this rule catch the attack
 * across the whole telemetry set?". This module answers the learner's
 * question: "I have THIS event — which rules fire on it, and which exact
 * clause matched or failed?"
 */
import type { Node, Branch } from "./rulelogic";
import { evalNode } from "./verify";
import type { Rule } from "./rules";

export type Event = Record<string, unknown>;

export function fieldOf(event: Event, field: string): unknown {
  if (field in event) return event[field];
  const lowered: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(event)) lowered[k.toLowerCase()] = v;
  return lowered[field.toLowerCase()] ?? null;
}

export interface ClauseTrace {
  field: string;
  op: string;
  expected: unknown;
  actual: unknown;
  pass: boolean;
  note?: string;
}

export interface AggNeed {
  fn: string;
  field: string;
  cmp: string;
  value: unknown;
  window_minutes: number | null;
  satisfiable_single: boolean;
  text: string;
}

export interface BranchTrace {
  table: string;
  clauses: ClauseTrace[];
  where_pass: boolean;
  group_by: string[];
  aggs: AggNeed[];
  fired: boolean;
}

export interface RuleEval {
  ruleId: string;
  title?: string;
  severity: string;
  sources: string[];
  applies: boolean;
  fired: boolean;
  branches: BranchTrace[];
  logic?: string;
  hypothesis?: string;
  stageIds: string[];
  controlIds: string[];
}

function describeAgg(agg: { fn: string; field: string; cmp: string; value: unknown; implicit?: boolean }): string {
  const field = agg.field === "*" ? "" : ` ${agg.field}`;
  return `${agg.fn}(${agg.field === "*" ? "*" : ` ${field.replace(/^ /, "")}`.trim()}) ${agg.cmp} ${agg.value}`.replace("( )", "(*)");
}

function singleObserved(agg: { fn: string; field: string; distinct: boolean }, evs: Event[]): number {
  if (agg.fn === "count") {
    if (agg.distinct) return new Set(evs.map((e) => String(fieldOf(e, agg.field)))).size;
    return evs.length;
  }
  const nums = evs.map((e) => {
    const f = Number(fieldOf(e, agg.field));
    return Number.isFinite(f) ? f : 0;
  });
  const sum = nums.reduce((a, b) => a + b, 0);
  if (agg.fn === "sum") return sum;
  if (agg.fn === "max") return nums.length ? Math.max(...nums) : 0;
  if (agg.fn === "min") return nums.length ? Math.min(...nums) : 0;
  return nums.length ? sum / nums.length : 0;
}

function cmpNum(actual: unknown, op: string, expected: unknown): boolean {
  if (op === "=" || op === "==") return actual === expected;
  if (op === "!=" || op === "<>") return actual !== expected;
  const a = Number(actual), b = Number(expected);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  switch (op) {
    case ">": return a > b;
    case ">=": return a >= b;
    case "<": return a < b;
    case "<=": return a <= b;
    default: return false;
  }
}

function leafNote(leaf: Node): string | undefined {
  if (leaf.op === "in" || leaf.op === "notin") {
    if (leaf.named_list) return String(leaf.assumption ?? "named reference list");
    return undefined;
  }
  if ((leaf.field === "ts" || leaf.func === "hour") && (leaf.op === "between" || leaf.op === "notbetween")) {
    return "evaluated against the event's UTC hour-of-day";
  }
  return undefined;
}

function traceBranch(rule: Rule, br: Branch, event: Event, lists: Record<string, string[]>): BranchTrace {
  const leaves: Node[] = [];
  const walk = (n: unknown) => {
    const node = n as Node;
    if (!node || typeof node !== "object") return;
    if (["=", "!=", ">", ">=", "<", "<=", "like", "nlike", "in", "notin", "isnull", "notnull", "between", "notbetween"].includes(node.op)) {
      leaves.push(node);
    }
    for (const c of node.args ?? []) walk(c);
  };
  walk(br.where);
  const clauses: ClauseTrace[] = leaves.map((leaf) => ({
    field: String(leaf.field ?? ""),
    op: leaf.op,
    expected: leaf.named_list
      ? `IN ${String(leaf.list_name)} (${((lists[String(leaf.list_name)] as string[]) ?? []).length} entries)`
      : leaf.value === undefined ? null : leaf.value,
    actual: fieldOf(event, String(leaf.field ?? "")),
    pass: evalNode(leaf, event, lists),
    note: leafNote(leaf),
  }));
  const wherePass = evalNode(br.where, event, lists);
  const aggs = br.having.filter((a) => !a.implicit).map((agg) => {
    const observed = singleObserved(agg, [event]);
    return {
      fn: agg.fn,
      field: agg.field,
      cmp: agg.cmp,
      value: agg.value,
      window_minutes: br.within_minutes ?? (br.bucket ? undefined : 60) ?? null,
      satisfiable_single: cmpNum(observed, agg.cmp, agg.value),
      text: describeAgg(agg) + (br.within_minutes || br.bucket ? ` within ${br.bucket ?? `${br.within_minutes}m`}` : ""),
    } as AggNeed;
  });
  const joiners = br.having_logic ?? aggs.map(() => "or").slice(1);
  let aggOk = aggs.length === 0;
  if (aggs.length) {
    let combined = aggs[0].satisfiable_single;
    joiners.forEach((j, i) => {
      const nxt = i + 1 < aggs.length ? aggs[i + 1].satisfiable_single : true;
      combined = j === "or" ? combined || nxt : combined && nxt;
    });
    aggOk = combined;
  }
  return {
    table: br.table || "any source",
    clauses,
    where_pass: wherePass,
    group_by: br.group_by,
    aggs,
    fired: wherePass && aggOk,
  };
}

/** Evaluate every rule against one event. Rules whose declared sources do not
 *  include the event's event_type are reported as not applicable. */
export function evalEvent(rules: Rule[], event: Event, lists: Record<string, string[]> = {}): { rules: RuleEval[]; fired: RuleEval[]; summary: Record<string, number> } {
  const type = String(event["event_type"] ?? "");
  const out: RuleEval[] = [];
  for (const rule of rules) {
    const applies = rule.sources.length === 0 || rule.sources.includes(type);
    const branches = applies ? rule.branches.map((br) => traceBranch(rule, br, event, lists)) : [];
    const fired = branches.some((b) => b.fired);
    out.push({
      ruleId: rule.id,
      title: rule.title,
      severity: rule.severity,
      sources: rule.sources,
      applies,
      fired,
      branches,
      logic: rule.logic,
      hypothesis: rule.description,
      stageIds: rule.stageIds,
      controlIds: rule.controlIds,
    });
  }
  const firedRules = out.filter((r) => r.fired);
  return {
    rules: out,
    fired: firedRules,
    summary: {
      rules_total: out.length,
      applicable: out.filter((r) => r.applies).length,
      fired: firedRules.length,
      clauses_evaluated: out.flatMap((r) => r.branches).flatMap((b) => b.clauses).length,
      clauses_passed: out.flatMap((r) => r.branches).flatMap((b) => b.clauses).filter((c) => c.pass).length,
    },
  };
}
