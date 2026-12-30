/**
 * Control-posture assessment: questionnaire, scoring, remediation plan, report payload.
 * Faithful port of chainforge/posture.py.
 */
import type { Registry, Dict } from "./registry";
import { now, slug, pyround } from "./util";

export const ANSWER_STATES = [
  { id: "absent", label: "Not in place", credit: 0.0 },
  { id: "partial", label: "Partial / in progress", credit: 0.4 },
  { id: "implemented", label: "Implemented", credit: 0.8 },
  { id: "verified", label: "Implemented & tested", credit: 1.0 },
  { id: "na", label: "Not applicable", credit: null },
] as const;

export const CREDIT: Record<string, number | null> = Object.fromEntries(ANSWER_STATES.map((a) => [a.id, a.credit]));

export const CATEGORY_LABELS: Record<string, string> = {
  IAM: "Identity & access", MCP: "MCP / tool gateway", ZT: "Zero trust & segmentation",
  RAG: "Retrieval & ingestion", SBX: "Sandbox & execution", SP: "Supply chain",
  MID: "Middleware & APIs", CACHE: "Session & cache", DATA: "Data warehouse",
  API: "API hardening", MON: "Monitoring & detection", IR: "Incident response",
  SEC: "Secrets & credential brokering", ORCH: "Orchestration & workflow",
};

const AI_SCOPED = new Set(["MCP", "RAG", "SBX", "ZT", "ORCH", "MON", "SEC", "API", "CACHE", "DATA", "MID", "SP"]);

export interface PostureItem extends Dict {
  id: string; name: string; category: string; category_label: string; types: string[];
  summary: string; ask: string; implementation: string; verification: string;
  stages: string[]; stage_labels: string[]; threats: string[]; frameworks: string[];
  weight: number; detections: string[];
  answer?: string | null; evidence?: string; owner?: string; target?: string; notes?: string;
}

export function questionnaire(
  reg: Registry,
  scope = "all",
  stages?: string[] | null,
): PostureItem[] {
  const items: PostureItem[] = [];
  for (const c of reg.controls) {
    const category = String(c["category"] ?? "OTHER");
    if (scope === "ai" && !AI_SCOPED.has(category)) continue;
    if (stages && stages.length && !(((c["stageIds"] as string[]) ?? []) as string[]).some((s) => stages.includes(s))) continue;
    const linkedThreats = (reg.threatsByControl[String(c["id"])] ?? []).map((t) => String(t["id"]));
    items.push({
      id: String(c["id"]),
      name: String(c["name"] ?? c["id"]),
      category,
      category_label: CATEGORY_LABELS[category] ?? category,
      types: (c["types"] as string[]) ?? [],
      summary: String(c["summary"] ?? ""),
      ask: "What proves this is in place? (system, ticket, screenshot, test result)",
      implementation: String(c["implementation"] ?? ""),
      verification: String(c["verification"] ?? ""),
      stages: (c["stageIds"] as string[]) ?? [],
      stage_labels: (((c["stageIds"] as string[]) ?? [])).map((s) => reg.stageLabel(s)),
      threats: linkedThreats,
      frameworks: (((c["frameworkMappings"] as Dict[]) ?? [])).map((m) => `${m["framework"]} · ${m["item"]}`),
      weight: reg.controlWeight(c),
      detections: (reg.detectionsByControl[String(c["id"])] ?? []).map((d) => String(d["id"])),
    });
  }
  items.sort((a, b) => (b.weight - a.weight) || a.category.localeCompare(b.category) || a.id.localeCompare(b.id));
  return items;
}

export interface AssessmentDoc extends Dict {
  id: string; client: string; assessor: string; scope: string; audience: string;
  industry: string; notes: string; created: string; updated: string; registry: string;
  items: Record<string, PostureItem>;
}

export function newAssessment(
  reg: Registry,
  client: string,
  assessor = "",
  scope = "all",
  audience = "internal",
  industry = "",
  notes = "",
): AssessmentDoc {
  const aid = `${slug(client)}-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`;
  const items: Record<string, PostureItem> = {};
  for (const it of questionnaire(reg, scope)) {
    items[it.id] = { ...it, answer: null, evidence: "", owner: "", target: "", notes: "" };
  }
  return {
    id: aid, client, assessor, scope, audience, industry, notes,
    created: now(), updated: now(), registry: reg.title, items,
  };
}

export function setAnswer(doc: AssessmentDoc, controlId: string, patch: Dict): AssessmentDoc {
  const item = doc.items[controlId] ?? (doc.items[controlId] = {
    id: controlId, name: controlId, weight: 2, answer: null, evidence: "", owner: "", target: "", notes: "",
    category: "OTHER", category_label: "Other", types: [], summary: "", ask: "", implementation: "",
    verification: "", stages: [], stage_labels: [], threats: [], frameworks: [], detections: [],
  } as PostureItem);
  for (const k of ["answer", "evidence", "owner", "target", "notes"]) {
    if (k in patch) (item as Dict)[k] = patch[k];
  }
  doc.updated = now();
  return doc;
}

export function score(doc: AssessmentDoc, reg?: Registry): Dict {
  const items = doc.items ?? {};
  const answered: Record<string, PostureItem> = {};
  for (const [k, v] of Object.entries(items)) if (v.answer) answered[k] = v;
  const scoredItems = Object.values(answered).filter((v) => v.answer !== "na");
  let totalWeight = 0;
  for (const it of Object.values(items)) totalWeight += Number(it.weight ?? 1);
  let earned = 0.0, considered = 0.0;
  const cats: Record<string, { earned: number; weight: number; answered: number; total: number; label: string; ids: string[] }> = {};
  for (const [cid, it] of Object.entries(items)) {
    const w = Number(it.weight ?? 1) || 1;
    const label = it.category_label || it.category;
    const cat = (cats[it.category ?? "OTHER"] ??= { earned: 0, weight: 0, answered: 0, total: 0, label, ids: [] });
    cat.label = label;
    cat.total += 1;
    cat.ids.push(cid);
    const ans = answered[cid]?.answer;
    if (ans && ans !== "na") {
      const credit = CREDIT[ans] ?? 0.0;
      earned += credit * w;
      considered += w;
      cat.earned += credit * w;
      cat.weight += w;
      cat.answered += 1;
    } else if (ans === "na") {
      totalWeight -= w;
    }
  }
  const gaps: Dict[] = [];
  for (const [cid, it] of Object.entries(items)) {
    const ans = answered[cid]?.answer;
    let residual: number;
    if (!ans) residual = Number(it.weight ?? 1) || 1;
    else if (ans === "na") residual = 0.0;
    else residual = (1.0 - (CREDIT[ans] ?? 0.0)) * (Number(it.weight ?? 1) || 1);
    if (residual > 0) {
      gaps.push({
        id: cid, name: it.name, category: it.category,
        category_label: it.category_label, residual: pyround(residual, 2),
        answer: ans || "unassessed", weight: it.weight, types: it.types,
        stage_labels: it.stage_labels, threats: it.threats,
        frameworks: it.frameworks, verification: it.verification,
        implementation: it.implementation, evidence: answered[cid] ? ((answered[cid].evidence ?? null)) : null,
      });
    }
  }
  gaps.sort((a, b) => (b.residual as number) - (a.residual as number));
  const overall = considered ? pyround((100 * earned) / considered, 1) : 0.0;
  const completion = Object.keys(items).length ? pyround((100 * scoredItems.length) / Object.keys(items).length, 1) : 0.0;
  const catRows = Object.values(cats).map((v) => ({
    key: Object.entries(cats).find(([, x]) => x === v)![0],
    label: v.label,
    score: v.weight ? pyround((100 * v.earned) / v.weight, 1) : null,
    answered: v.answered, total: v.total,
    residual: pyround(v.weight - v.earned, 1),
  }));
  catRows.sort((a, b) => ((b.score ?? 0) - (a.score ?? 0)) || (b.total - a.total));
  return {
    overall,
    completion,
    answered: Object.keys(answered).length,
    total: Object.keys(items).length,
    unanswered: Object.keys(items).length - Object.keys(answered).length,
    critical_gaps: gaps.filter((g) => (g.residual as number) >= 8).length,
    categories: catRows,
    gaps: gaps.slice(0, 40),
    gap_count: gaps.length,
    band: band(overall, completion),
  };
}

export function band(overall: number, completion: number): string {
  if (completion < 40) return "incomplete";
  if (overall >= 80) return "resilient";
  if (overall >= 60) return "managed";
  if (overall >= 40) return "fragile";
  return "exposed";
}

export function effort(control: Dict): string {
  const span = (((control["stageIds"] as string[]) ?? []).length) + (((control["frameworkMappings"] as Dict[]) ?? []).length);
  const text = (String(control["implementation"] ?? "") + " " + String(control["name"] ?? "")).toLowerCase();
  const heavy = ["re-architect", "migrate", "broker", "hsm", "central", "renovation", "rewrite", "network segmentation", "microsegment"]
    .some((k) => text.includes(k));
  if (heavy || span >= 5) return "L";
  if (span >= 3) return "M";
  return "S";
}

export function plan(doc: AssessmentDoc, reg: Registry, limit = 30): Dict {
  const sc = score(doc, reg) as Dict;
  const byId = new Map(reg.controls.map((c) => [String(c["id"]), c]));
  const phases: Record<string, Dict[]> = { "stop-the-chain": [], "prove-it": [], "harden": [], govern: [] };
  for (const g of sc.gaps as Dict[]) {
    const c = byId.get(String(g.id)) ?? {};
    const types = ((g.types as string[]) ?? []).map((t) => String(t).toLowerCase());
    const entryStage = (((c["stageIds"] as string[]) ?? []) as string[]).some((s) => ["STAGE-01", "STAGE-02", "STAGE-07", "STAGE-08"].includes(s));
    const row = {
      ...g,
      stages: c["stageIds"] ?? [],
      owner: doc.items[String(g.id)]?.owner ?? "",
      target: doc.items[String(g.id)]?.target ?? "",
      effort: effort(c),
      dependencies: c["dependencies"] ?? [],
    };
    if (entryStage && (g.answer === null || g.answer === "absent")) phases["stop-the-chain"].push(row);
    else if (types.includes("detective") || types.includes("corrective")) phases["prove-it"].push(row);
    else if (["MON", "IR", "GOV"].includes(String(g.category)) || types.join(" ").includes("governance")) phases.govern.push(row);
    else phases.harden.push(row);
  }
  const quickWins = (sc.gaps as Dict[]).filter((g) => (g as Dict & { effort?: string }).effort === "S" && (g.residual as number) >= 4).slice(0, 8);
  const totals = Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, v.length]));
  return {
    phases,
    score: Object.fromEntries(["overall", "completion", "answered", "total", "critical_gaps", "band"].map((k) => [k, sc[k]])),
    quick_wins: quickWins,
    totals,
  };
}

export function reportPayload(doc: AssessmentDoc, reg: Registry): Dict {
  const sc = score(doc, reg);
  const pl = plan(doc, reg);
  const chain = reg.chainSummary();
  const stageScores: Dict[] = [];
  for (const st of chain.stages) {
    const ids = (reg.controlsByStage[String(st.id)] ?? []).map((c) => String(c["id"]));
    let pts = 0.0, tot = 0.0;
    for (const cid of ids) {
      const item = doc.items[cid];
      const w = Number(item?.weight ?? 1);
      const ans = item?.answer;
      if (ans && ans !== "na") {
        tot += w;
        pts += (CREDIT[ans] ?? 0.0) * w;
      } else if (!ans) {
        tot += w;
      }
    }
    stageScores.push({
      ...st,
      score: tot ? pyround((100 * pts) / tot, 1) : null,
      assessed: Boolean(tot),
    });
  }
  const frameworks: Record<string, { controls: number; earned: number; items: Set<string> }> = {};
  for (const [cid, it] of Object.entries(doc.items)) {
    const ans = it.answer;
    const credit = ans && ans !== "na" ? CREDIT[ans] : null;
    for (const m of ((reg.index[cid] ?? {})["frameworkMappings"] as Dict[]) ?? []) {
      const fw = (frameworks[String(m["framework"])] ??= { controls: 0, earned: 0, items: new Set() });
      fw.controls += 1;
      fw.items.add(String(m["item"]));
      if (credit) fw.earned += credit;
    }
  }
  const fwRows = Object.entries(frameworks).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({
    framework: k, controls: v.controls, mapped_items: v.items.size,
    avg_completion: v.controls ? pyround((100 * v.earned) / v.controls, 1) : 0,
  }));
  return {
    assessment: Object.fromEntries(["id", "client", "assessor", "scope", "audience", "industry", "notes", "created", "updated", "registry"].map((k) => [k, doc[k]])),
    score: sc, plan: pl, stage_scores: stageScores, frameworks: fwRows,
    answers: doc.items, generated: now(),
  };
}
