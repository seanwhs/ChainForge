/**
 * AI-incident tabletop (TTX) facilitator — port of chainforge/ttx.py.
 */
import type { Registry, Dict } from "./registry";
import { now, slug, pyround } from "./util";

export interface SessionDoc extends Dict {
  id: string; client: string; facilitator: string; objective: string; duration: number;
  participants: string[]; created: string; updated: string; running: boolean;
  started: string | null; elapsed: number; clock: number;
  reveal_at: Record<string, number>;
  timeline: Array<{ injectId: string; waveId: string; at: number }>;
  waves: Dict[];
  revealed: Record<string, { at_clock?: number; seen?: boolean; decided?: boolean }>;
  logs: Dict[];
  wave_review: Record<string, Dict>;
  score_plan?: Dict;
  due?: string[];
  current_wave?: string;
}

export function buildPlan(reg: Registry): Dict {
  const injects = new Map(reg.ttxInjects.map((i) => [String(i["id"]), i]));
  const waves: Dict[] = [];
  for (const w of reg.ttxWaves) {
    const items = (((w["injectIds"] as string[]) ?? [])).filter((i) => injects.has(i)).map((i) => injects.get(i)!);
    waves.push({
      id: w["id"], number: (w["number"] as number) ?? waves.length + 1, title: w["title"],
      description: (w["description"] as string) ?? "", stages: (w["stageIds"] as string[]) ?? [],
      complications: (w["complications"] as string[]) ?? [], guidance: (w["facilitatorGuidance"] as string) ?? "",
      criteria: (w["evaluationCriteria"] as string[]) ?? [],
      injects: items.map((i) => ({
        id: i["id"], title: i["title"], body: (i["body"] as string) ?? "",
        decision: (i["decisionRequired"] as string) ?? "",
        discussion: (i["expectedDiscussion"] as string[]) ?? [],
        evaluation: (i["evaluation"] as string) ?? "",
      })),
    });
  }
  const total = waves.reduce((acc, w) => acc + (w["injects"] as Dict[]).length, 0) || 1;
  return {
    waves, inject_count: total,
    objective: (reg.meta["ttxObjective"] as string) ?? "",
    default_minutes: 120,
  };
}

export function createSession(
  reg: Registry,
  client: string,
  facilitator = "",
  duration = 120,
  participants: string[] | null = null,
  objective = "",
): SessionDoc {
  const plan0 = buildPlan(reg);
  const total = plan0.inject_count as number;
  const step = Math.max(5, Math.round(duration / Math.max(total, 1)));
  const timeline: SessionDoc["timeline"] = [];
  let t = 0;
  for (const w of plan0.waves as Dict[]) {
    for (const i of w["injects"] as Dict[]) {
      t += step;
      timeline.push({ injectId: String(i["id"]), waveId: String(w["id"]), at: Math.min(t, duration) });
    }
  }
  const stamp = now().replace(/:/g, "").replace("+", "Z").slice(0, 13).replace(/-/g, "");
  const sid = `${slug(client || "session")}-${stamp}`;
  return {
    id: sid, client, facilitator,
    objective: objective || "Validate detection, containment and handoff for an AI-mediated intrusion chain.",
    duration, participants: participants ?? [], created: now(), updated: now(),
    running: false, started: null, elapsed: 0, clock: 0,
    reveal_at: Object.fromEntries(timeline.map((i) => [i.injectId, i.at])),
    timeline,
    waves: plan0.waves as Dict[],
    revealed: {}, logs: [], wave_review: {},
    score_plan: plan0,
  };
}

export function patchSession(doc: SessionDoc, payload: Dict): SessionDoc {
  for (const k of ["running", "clock", "elapsed", "objective", "facilitator", "client", "duration"]) {
    if (k in payload) doc[k] = payload[k];
  }
  if (payload["action"] === "start" && !doc.started) {
    doc.started = now();
    doc.running = true;
  }
  if (payload["action"] === "pause" || payload["action"] === "stop") {
    // original semantics: running = (action === "start") -> always false here
    doc.running = false;
  }
  if (Array.isArray(payload["participants"])) {
    doc.participants = (payload["participants"] as unknown[]).filter((p) => String(p).trim()).map((p) => String(p).trim());
  }
  doc.due = dueInjects(doc);
  doc.current_wave = currentWave(doc);
  doc.updated = now();
  return doc;
}

export function revealInject(doc: SessionDoc, injectId: string): SessionDoc {
  doc.revealed[injectId] = { at_clock: doc.clock ?? 0, seen: true };
  doc.updated = now();
  return doc;
}

export function addLog(doc: SessionDoc, entry: Dict): SessionDoc {
  const row = {
    id: `L${String((doc.logs?.length ?? 0) + 1).padStart(3, "0")}`,
    kind: (entry["kind"] as string) ?? "note",
    text: (entry["text"] as string) ?? "",
    owner: (entry["owner"] as string) ?? "",
    due: (entry["due"] as string) ?? "",
    waveId: (entry["waveId"] as string) || currentWave(doc),
    injectId: (entry["injectId"] as string) ?? "",
    clock: doc.clock ?? 0,
    at: now(),
  };
  (doc.logs ??= []).push(row);
  if (row.kind === "decision" && row.injectId) {
    doc.revealed[row.injectId] ??= {};
    doc.revealed[row.injectId].decided = true;
  }
  doc.updated = now();
  return doc;
}

export function reviewWave(doc: SessionDoc, waveId: string, payload: Dict): SessionDoc {
  doc.wave_review ??= {};
  doc.wave_review[waveId] = {
    outcome_rating: (payload["outcome_rating"] as string) ?? "",
    criteria: (payload["criteria"] as Record<string, boolean>) ?? {},
    notes: (payload["notes"] as string) ?? "",
    at: now(),
  };
  doc.updated = now();
  return doc;
}

export function dueInjects(doc: SessionDoc): string[] {
  const out: string[] = [];
  for (const item of doc.timeline ?? []) {
    if (!(item.injectId in (doc.revealed ?? {})) && (doc.clock ?? 0) >= item.at) out.push(item.injectId);
  }
  return out;
}

export function currentWave(doc: SessionDoc): string {
  let active: string | null = null;
  const clock = doc.clock ?? 0;
  for (const w of doc.waves ?? []) {
    const times = ((w["injects"] as Dict[]) ?? []).map((i) => doc.reveal_at[String(i["id"])] ?? 1e9);
    if (times.length && Math.min(...times) <= clock) active = String(w["id"]);
  }
  return active || ((doc.waves?.[0] as Dict)?.["id"] as string) || "";
}

export function scorecard(doc: SessionDoc, reg: Registry): Dict {
  const waves = doc.waves ?? [];
  const reviews = doc.wave_review ?? {};
  const totalInjects = waves.reduce((acc, w) => acc + ((w["injects"] as Dict[]).length), 0) || 1;
  const decided = Object.values(doc.revealed ?? {}).filter((v) => v["decided"]).length;
  const decisions = (doc.logs ?? []).filter((l) => l["kind"] === "decision");
  const owned = decisions.filter((l) => l["owner"]);
  const dated = decisions.filter((l) => l["due"] || l["owner"]);
  const criteriaTotal = waves.reduce((acc, w) => acc + ((w["criteria"] as string[]).length), 0);
  const criteriaMet = waves.reduce(
    (acc, w) => acc + Object.values((reviews[String(w["id"])]?.["criteria"] as Record<string, boolean>) ?? {}).filter(Boolean).length,
    0,
  );
  const findings = (doc.logs ?? []).filter((l) => l["kind"] === "finding");
  const followups = (doc.logs ?? []).filter((l) => l["kind"] === "followup");
  const controlsAtRisk = [...new Set(
    waves
      .filter((w) => !Object.keys((reviews[String(w["id"])]?.["criteria"] as Record<string, boolean>) ?? {}).length)
      .flatMap((w) => ((w["stages"] as string[]) ?? []).flatMap((sid) => (reg.controlsByStage[sid] ?? []).map((c) => String(c["id"])))),
  )].sort();
  const coverage = pyround((100 * decided) / totalInjects, 1);
  const readiness = pyround(Math.min(
    100,
    coverage * 0.4 +
      ((100 * owned.length) / Math.max(decisions.length, 1)) * 0.3 +
      ((100 * criteriaMet) / Math.max(criteriaTotal, 1)) * 0.3,
  ), 1);
  return {
    injects_total: totalInjects, injects_decided: decided, coverage,
    waves_reviewed: Object.keys(reviews).length, waves_total: waves.length,
    decisions: decisions.length, decisions_with_owner: owned.length,
    decisions_with_timeline: dated.length, criteria_total: criteriaTotal,
    criteria_met: criteriaMet, findings: findings.length, followups: followups.length,
    readiness, controls_unexercised: controlsAtRisk.slice(0, 40),
  };
}

export function afterAction(doc: SessionDoc, reg: Registry): Dict {
  const waves: Dict[] = [];
  for (const w of doc.waves ?? []) {
    const rv = (doc.wave_review ?? {})[String(w["id"])] ?? {};
    const logs = (doc.logs ?? []).filter((l) => l["waveId"] === w["id"]);
    const rvCriteria = (rv["criteria"] as Record<string, boolean>) ?? {};
    waves.push({
      id: w["id"], number: w["number"], title: w["title"],
      stages: w["stages"] ?? [], complications: w["complications"] ?? [],
      injects: ((w["injects"] as Dict[]) ?? []).map((i) => ({
        id: i["id"], title: i["title"], decision: i["decision"],
        revealed: String(i["id"]) in (doc.revealed ?? {}),
        discussion: i["discussion"] ?? [],
      })),
      criteria: (((w["criteria"] as string[]) ?? [])).map((c, idx) => ({ text: c, met: Boolean(rvCriteria[String(idx)]) })),
      outcome_rating: (rv["outcome_rating"] as string) ?? "not reviewed",
      notes: (rv["notes"] as string) ?? "",
      decisions: logs.filter((l) => l["kind"] === "decision").map((l) => ({ text: l["text"], owner: l["owner"] ?? "", due: l["due"] ?? "" })),
      actions: logs.filter((l) => l["kind"] === "followup" || l["kind"] === "action").map((l) => ({ text: l["text"], owner: l["owner"] ?? "", due: l["due"] ?? "" })),
      findings: logs.filter((l) => l["kind"] === "finding").map((l) => ({ text: l["text"] })),
      iocs: logs.filter((l) => l["kind"] === "ioc").map((l) => ({ text: l["text"] })),
    });
  }
  const sc = scorecard(doc, reg);
  const gaps = waves
    .filter((w) => (w["criteria"] as Dict[]).length && !(w["criteria"] as Dict[]).every((x) => x["met"]))
    .flatMap((w) => ((w["stages"] as string[]) ?? []).map((s) => ({
      stage: s,
      controls: (reg.controlsByStage[s] ?? []).slice(0, 6).map((c) => String(c["id"])),
    })));
  return {
    session: {
      id: doc.id, client: doc.client, facilitator: doc.facilitator,
      objective: doc.objective, participants: doc.participants ?? [],
      created: doc.created, started: doc.started,
      duration_planned: doc.duration, clock_used: doc.clock,
    },
    scorecard: sc, waves,
    cross_inject_gaps: gaps,
    unexercised_controls: sc.controls_unexercised,
    decision_log: doc.logs ?? [],
  };
}
