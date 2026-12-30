/** Runs the detection rules over user-uploaded log records. */
import { branchHits, type Event } from "./verify";
import type { Branch, Node } from "./rulelogic";

export type UploadRule = { id: string; title?: string; severity: string; sources: string[]; branches: Branch[] };

export function parseRecords(name: string, text: string): Event[] | Record<string, unknown> {
  const body = text.replace(/^\uFEFF/, "").trim();
  if (/\.csv$/i.test(name)) return parseCsv(body);
  if (/\.(jsonl|ndjson)$/i.test(name)) return body.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  return JSON.parse(body);
}

function parseCsv(text: string): Event[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], row = rows[rows.length - 1];
    if (c === '"' && quoted && text[i + 1] === '"') { row[row.length - 1] += c; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) row.push("");
    else if (c === "\n" && !quoted) rows.push([""]);
    else if (c !== "\r" || quoted) row[row.length - 1] += c;
  }
  const [head, ...data] = rows;
  return data.map((r) => Object.fromEntries(head.map((h, i) => {
    const v = r[i] ?? "";
    return [h.trim(), /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v) ? Number(v) : v];
  })));
}

export function ruleFields(rule: UploadRule): string[] {
  const out = new Set<string>();
  const add = (f?: string) => f?.split(",").forEach((x) => { if (x.trim() && x.trim() !== "*") out.add(x.trim()); });
  const walk = (n?: Node) => { if (!n) return; add(n.field); n.args?.forEach(walk); };
  for (const b of rule.branches) {
    walk(b.where);
    b.group_by?.forEach(add);
    b.having.forEach((a) => add(a.field));
  }
  return [...out];
}

const listNames = (n?: Node): string[] => (!n ? [] : [...(n.list_name ? [n.list_name] : []), ...(n.args ?? []).flatMap(listNames)]);

export function analyseEvents(records: Event[], rules: UploadRule[], sampleLists: Record<string, string[]>, userLists: Record<string, string[]>, defaultType: string) {
  const events: Event[] = records.map((r, i) => ({ ...r, event_type: r.event_type || defaultType, event_id: `row-${i + 1}` }));
  const lists = { ...sampleLists, ...userLists };
  const results = rules.map((rule) => {
    const pool = events.filter((e) => rule.sources.includes(String(e.event_type)));
    const present = new Set(pool.flatMap((e) => Object.keys(e).map((k) => k.toLowerCase())));
    const missing = pool.length ? ruleFields(rule).filter((f) => !present.has(f.toLowerCase())) : [];
    const ran = pool.length > 0;
    const hits = new Set<string>();
    if (ran) for (const b of rule.branches) branchHits(rule, b, events, lists)[0].forEach((e) => hits.add(String(e.event_id)));
    const matched = events.filter((e) => hits.has(String(e.event_id)));
    return {
      id: rule.id, title: rule.title ?? rule.id, severity: rule.severity, sources: rule.sources,
      status: !ran ? "not run" : matched.length ? "matched" : missing.length ? "inconclusive" : "no match",
      reason: !pool.length ? `no ${rule.sources.join(" or ")} records` : missing.length ? `fields absent from your records, so check this result: ${missing.join(", ")}` : "",
      sampleLists: ran ? rule.branches.flatMap((b) => listNames(b.where)).filter((l) => !(l in userLists)) : [],
      count: matched.length,
      rows: matched.slice(0, 50).map((e) => String(e.event_id)),
      evidence: matched.slice(0, 3),
    };
  });
  const known = new Set(rules.flatMap((r) => r.sources));
  return { records: events.length, unrecognised: events.filter((e) => !known.has(String(e.event_type))).length, results };
}
