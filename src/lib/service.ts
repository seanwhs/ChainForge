/**
 * Service layer — mirrors server.py's handlers on top of the TS engines,
 * with per-user persistence in Neon (or memory in preview mode).
 */
import { Registry, type Dict } from "@/lib/engine/registry";
import { factory, rulePublic, render, buildRule, type Rule } from "@/lib/engine/rules";
import { verifyAll, verifyRule } from "@/lib/engine/verify";
import * as PO from "@/lib/engine/posture";
import * as BL from "@/lib/engine/blast";
import * as TX from "@/lib/engine/ttx";
import * as ST from "@/lib/engine/studio";
import { reportPayload } from "@/lib/engine/posture";
import { afterAction } from "@/lib/engine/ttx";
import { referenceLists, telemetryEvents, registryJson, builtinInventories } from "@/lib/data";
import * as store from "@/lib/store";
import { hasDb } from "@/lib/db";
import { evalEvent, type Event } from "@/lib/engine/sandbox";
import type { Principal } from "@/lib/auth";
import type { Block } from "@/lib/engine/report";

let REG: Registry | null = null;
let RULES_BUNDLE: { rules: Rule[]; summary: Dict } | null = null;

export function registry(): Registry {
  if (!REG) REG = new Registry(registryJson(), "bundled:enterprise-defense.json", "enterprise-defense");
  return REG;
}

export function events(): Dict[] {
  return telemetryEvents();
}

export function lists(): Record<string, string[]> {
  return referenceLists();
}

export function rulesBundle() {
  if (!RULES_BUNDLE) RULES_BUNDLE = factory(registry().detections, registry().telemetryEvents);
  return RULES_BUNDLE;
}

const g = globalThis as unknown as { __cfVerify?: ReturnType<typeof verifyAll> };
export function verification() {
  if (!g.__cfVerify) g.__cfVerify = verifyAll(rulesBundle().rules, events(), lists());
  return g.__cfVerify;
}

// ---------------------------------------------------------------- overview / health
export async function overview(user: Principal): Promise<Dict> {
  const reg = registry();
  const v = verification();
  const chain = reg.chainSummary();
  const invRows = blastInventoryRows();
  const sessions = await ttxList(user);
  const assessments = await postureList(user);
  return {
    registry: { title: reg.title, counts: reg.counts(), source: "bundled:enterprise-defense.json" },
    chain,
    rules: {
      total: v.summary.rules,
      proven: v.summary.proven,
      unproven: (v.summary.unproven as string[]).length,
      crosscheck: `${v.summary.crosscheck_agreement}/${v.summary.crosscheck_total}`,
    },
    posture: {
      assessments: (assessments as Dict[]).length,
      latest: (assessments as Dict[])[0] ?? null,
      controls: reg.controls.length,
    },
    blast: { inventories: invRows },
    ttx: {
      sessions: (sessions.sessions as Dict[]).length,
      waves: (reg.doc["ttxWaves"] as Dict[]).length,
      injects: (reg.doc["ttxInjects"] as Dict[]).length,
    },
    studio: { artefacts: Object.keys(ST.ARTIFACTS) },
  };
}

export function health(): Dict {
  const reg = registry();
  return {
    ok: true,
    registry: reg.title,
    events: events().length,
    state: hasDb() ? "neon-postgres" : "in-memory (preview)",
    clerk: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? "clerk" : "demo-mode",
    at: new Date().toISOString().replace("Z", "+00:00"),
  };
}

export function registryPayload(): Dict {
  const reg = registry();
  return {
    title: reg.title,
    counts: reg.counts(),
    controls: reg.controls.map((c) => ({
      id: c["id"], name: c["name"], category: c["category"], stages: c["stageIds"],
      types: c["types"], weight: reg.controlWeight(c),
    })),
    stages: reg.stages,
    frameworks: Object.keys(reg.frameworkIndex).sort(),
    framework_index: Object.fromEntries(Object.entries(reg.frameworkIndex).map(([k, v]) => [k, v.length])),
    threats: reg.threats.length,
    omissions: (reg.doc["omissions"] as Dict[]) ?? [],
  };
}

export function chainPayload(): Dict {
  return registry().chainSummary();
}

// ---------------------------------------------------------------- rules module
export function ruleById(id: string): Rule | undefined {
  return rulesBundle().rules.find((r) => r.id === id);
}

export function ruleRender(id: string, dialect: string): Dict | null {
  const rule = ruleById(id);
  if (!rule) return null;
  const renders: Dict = {};
  for (const d of ["sigma", "spl", "esql", "kql", "canonical"]) renders[d] = render(rule, d);
  return { rule: rulePublic(rule), renders, notes: notesOf(rule) };
}

function notesOf(rule: Rule): string[] {
  // rule_notes lives in rules.ts but isn't exported there; recompute via render notes
  return (render(rule, "spl").match(/^\/\/ (.+)$/gm) ?? []).slice(1).map((l) => l.replace(/^\/\/ /, ""));
}

export function patchRule(payload: Dict): Dict | { error: string } {
  const rid = String(payload["rule_id"] ?? "");
  const rule0 = ruleById(rid);
  if (!rule0) return { error: "rule not found" };
  const detection: Dict = {
    id: rid,
    title: (payload["title"] as string) ?? rule0.title,
    hypothesis: (payload["hypothesis"] as string) ?? rule0.description,
    logic: (payload["logic"] as string) ?? rule0.logic,
    logSources: (payload["sources"] as string[]) ?? rule0.declared_sources,
    stageIds: rule0.stageIds,
    controlIds: rule0.controlIds,
  };
  const rule = buildRule(detection, registry().telemetryEvents);
  return finishRuleResponse(rule);
}

export function addRule(payload: Dict): Dict | { error: string } {
  const logic = payload["logic"] as string | undefined;
  if (!logic) return { error: "paste a detection in the registry's SQL-ish logic form" };
  const detection: Dict = {
    id: (payload["id"] as string) ?? "CUSTOM-001",
    title: (payload["title"] as string) ?? "Ad-hoc detection",
    hypothesis: (payload["hypothesis"] as string) ?? "",
    logic,
    logSources: (payload["sources"] as string[]) ?? registry().telemetryEvents.map((e) => String(e["id"])),
    stageIds: (payload["stages"] as string[]) ?? [],
    controlIds: (payload["controls"] as string[]) ?? [],
  };
  const rule = buildRule(detection, registry().telemetryEvents);
  const integrity = ST.validateAny(registryJson(), "registry");
  const out = finishRuleResponse(rule) as Dict;
  out["integrity"] = integrity;
  return out;
}

function finishRuleResponse(rule: Rule): Dict {
  return {
    rule: rulePublic(rule),
    renders: {
      sigma: render(rule, "sigma"),
      spl: render(rule, "spl"),
      esql: render(rule, "esql"),
      kql: render(rule, "kql"),
      canonical: render(rule, "canonical"),
    },
    verification: verifyRule(rule, events(), lists()),
  };
}

export function ciTest(failOn = "unproven"): Dict {
  const v = verification();
  const lines = v.results.map((r) => {
    const mark = r.status === "proven" ? "PASS" : r.status === "noisy" ? "WARN" : "FAIL";
    const agg = r.groups.length ? ` · ${r.groups.map((gr) => `${gr.agg.fn}(${gr.agg.field})=${gr.observed}`).join(", ")}` : "";
    return `[${mark}] ${r.ruleId} ${r.title}: attack ${r.hits_attack}, baseline ${r.hits_baseline}, precision ${r.precision}%${agg}`;
  });
  const s = v.summary;
  lines.push(
    `summary: ${s.proven}/${s.rules} proven, ${s.noisy} noisy, ${(s.unproven as string[]).length} unproven, cross-check ${s.crosscheck_agreement}/${s.crosscheck_total}`,
  );
  const failUnproven = failOn === "unproven" || failOn === "both";
  const failNoisy = failOn === "noisy" || failOn === "both";
  const exit = ((failUnproven && (s.unproven as string[]).length > 0) || (failNoisy && (s.noisy as number) > 0)) ? 1 : 0;
  return { log: lines.join("\n"), exit_code: exit, summary: v.summary };
}

export async function exportContentPack(user: Principal): Promise<Dict> {
  const reg = registry();
  const bundle = rulesBundle();
  const v = verification();
  const files: Array<{ name: string; content: string; mime: string }> = [];
  for (const d of ["sigma", "spl", "esql", "kql"]) {
    for (const rule of bundle.rules) {
      files.push({ name: `${d}/${rule.id}.${{ sigma: "yml", spl: "spl", esql: "esql", kql: "kql" }[d]}`, content: render(rule, d), mime: "text/plain" });
    }
  }
  files.push({ name: "rules.json", content: JSON.stringify(bundle.rules, null, 2), mime: "application/json" });
  files.push({
    name: "README.md",
    content: `# Detection content — ${reg.title}\n\nGenerated ${new Date().toISOString()} from the canonical registry (${bundle.rules.length} rules).\n\n` +
      "- `sigma/` — Sigma rules; convert per backend with pySigma\n- `spl/` — Splunk SPL\n- `esql/` — Elastic ES|QL\n- `kql/` — Microsoft Sentinel / Defender KQL\n\n" +
      "Aggregation windows and thresholds are documented per rule in `x_chained_ai_aggregation` because Sigma has no portable aggregation syntax. " +
      "Named reference lists appear in `x_chained_ai_reference_lists` and must be populated before go-live.\n",
    mime: "text/markdown",
  });
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.content);
  const buffer = await zip.generateAsync({ type: "base64" });
  const name = `rules-${new Date().toISOString().replace(/[:+]/g, "-").replace(".000Z", "Z")}.zip`;
  await store.putExport(user.id, name, "application/zip", buffer);
  return { zip: name, files: files.length + 1, verification: v.summary };
}

// ---------------------------------------------------------------- posture module
export async function postureList(user: Principal): Promise<Dict[]> {
  const reg = registry();
  const docs = await store.listAssessments(user.id);
  const rows = docs.map((d) => {
    const scored = PO.score(d as PO.AssessmentDoc, reg);
    return {
      id: d["id"], client: d["client"], created: d["created"], updated: d["updated"],
      assessor: d["assessor"], scope: d["scope"],
      score: scored["overall"], answered: scored["answered"], total: scored["total"],
      critical_gaps: scored["critical_gaps"],
    };
  });
  rows.sort((a, b) => String(b["updated"]).localeCompare(String(a["updated"])));
  return rows;
}

export async function postureCatalogue(scope: string): Promise<Dict> {
  const reg = registry();
  const items = PO.questionnaire(reg, scope === "ai" ? "ai" : "all");
  const byCategory: Record<string, Dict[]> = {};
  for (const it of items) (byCategory[it.category_label] ??= []).push(it);
  const categories = Object.entries(byCategory).map(([label, arr]) => ({ label, count: arr.length }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return { items, by_category: byCategory, states: PO.ANSWER_STATES, categories };
}

export async function postureCreate(user: Principal, body: Dict): Promise<Dict> {
  const reg = registry();
  const doc = PO.newAssessment(
    reg,
    String(body["client"] ?? "Unnamed client"),
    String(body["assessor"] ?? ""),
    String(body["scope"] ?? "all"),
    String(body["audience"] ?? "internal"),
    String(body["industry"] ?? ""),
    String(body["notes"] ?? ""),
  );
  await store.saveAssessment(doc.id, user.id, doc as unknown as Dict);
  await postureList(user);
  return { assessment: { id: doc.id, client: doc.client, created: doc.created, scope: doc.scope } };
}

export async function postureDemo(user: Principal): Promise<Dict> {
  const reg = registry();
  const doc = PO.newAssessment(reg, "Northlake Retail (demo)", "Greymatter Chain Forge demo", "all", "board", "retail", "Seeded demo assessment with deterministic answers (seed 7).");
  let s = 7;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const states = ["absent", "partial", "implemented", "verified"];
  for (const [cid, item] of Object.entries(doc.items)) {
    const r = rnd();
    const critical = (item.weight as number) >= 8;
    const pick = critical ? states[Math.floor(r * 4)] : states[2 + Math.floor(r * 2)] ?? "implemented";
    doc.items[cid] = {
      ...item,
      answer: pick,
      evidence: pick === "absent" ? "" : `Screenshot + ticket (${cid})`,
      owner: pick === "absent" ? "" : "Platform security",
      target: pick === "absent" ? "Q2 follow-up" : "",
    };
  }
  await store.saveAssessment(doc.id, user.id, doc as unknown as Dict);
  await postureList(user);
  return { assessment: { id: doc.id, client: doc.client }, payload: reportPayload(doc, reg) };
}

export async function postureAnswer(user: Principal, body: Dict): Promise<Dict | { error: string }> {
  const id = String(body["id"] ?? "");
  const doc = (await store.getAssessment(id, user.id)) as unknown as PO.AssessmentDoc | null;
  if (!doc) return { error: "assessment not found", id };
  const patch: Dict = {};
  for (const k of ["answer", "evidence", "owner", "target", "notes"]) if (k in body) patch[k] = body[k];
  PO.setAnswer(doc, String(body["control"] ?? ""), patch);
  await store.saveAssessment(id, user.id, doc as unknown as Dict);
  await postureList(user);
  return { score: PO.score(doc, registry()), updated: doc.updated };
}

export async function postureGet(user: Principal, id: string): Promise<Dict | { error: string }> {
  const doc = (await store.getAssessment(id, user.id)) as unknown as PO.AssessmentDoc | null;
  if (!doc) return { error: "assessment not found", id };
  return { assessment: doc, score: PO.score(doc, registry()), plan: PO.plan(doc, registry()) };
}

export async function postureReport(user: Principal, id: string): Promise<Dict | { error: string }> {
  const reg = registry();
  const doc = (await store.getAssessment(id, user.id)) as unknown as PO.AssessmentDoc | null;
  if (!doc) return { error: "assessment not found", id };
  const payload = reportPayload(doc, reg);
  const title = `AI control posture — ${doc.client}`;
  const subtitle = `Assessment ${doc.id} · scope ${doc.scope} · audience ${doc.audience}`;
  const meta = [`registry: ${reg.title}`, `assessor: ${doc.assessor || "—"}`, `updated: ${doc.updated}`];
  const { blocks, outName } = postureBlocks(payload, doc);
  const files = await writeReport(user, outName, title, subtitle, meta, blocks);
  return { payload, title, files };
}

function postureBlocks(payload: Dict, doc: PO.AssessmentDoc): { blocks: Array<Block>; outName: string } {
  const sc = payload.score as Dict;
  const pl = payload.plan as Dict;
  const blocks: Array<Block> = [];
  blocks.push({ h2: "Result" } as Block);
  blocks.push({
    stats: [
      { k: "posture (weighted credit)", v: `${sc.overall}%`, tone: (sc.overall as number) >= 60 ? "ok" : (sc.overall as number) >= 40 ? "warn" : "bad" },
      { k: "completion", v: `${sc.completion}%` },
      { k: "critical gaps", v: String(sc.critical_gaps), tone: (sc.critical_gaps as number) > 0 ? "bad" : "ok" },
      { k: "band", v: String(sc.band) },
    ] as never,
  } as Block);
  blocks.push({
    table: {
      head: ["Domain", "Score", "Answered", "Residual"],
      rows: (sc.categories as Dict[]).map((c) => [
        `${c.key} — ${c.label}`,
        { bar: (c.score as number | null) ?? 0 },
        `${c.answered}/${c.total}`,
        c.residual,
      ]),
    },
  } as Block);
  blocks.push({ h2: "Chain stage coverage" } as Block);
  blocks.push({
    table: {
      head: ["Stage", "Score", "Assessed"],
      rows: (payload.stage_scores as Dict[]).map((s) => [
        `${s.n}. ${s.label}`,
        { bar: (s.score as number | null) ?? 0 },
        s.assessed ? "yes" : "no",
      ]),
    },
  } as Block);
  blocks.push({ h2: "Priority gaps" } as Block);
  blocks.push({
    table: {
      head: ["Control", "Residual", "State"],
      rows: ((sc.gaps as Dict[]) ?? []).slice(0, 20).map((g) => [
        `${g.id} — ${g.name}`,
        g.residual,
        { pill: String(g.answer), tone: (g.residual as number) >= 8 ? "critical" : "high" },
      ]),
    },
  } as Block);
  const phaseTitles: Record<string, string> = {
    "stop-the-chain": "1 · Stop the chain",
    "prove-it": "2 · Prove and detect",
    "harden": "3 · Harden",
    "govern": "4 · Govern and monitor",
  };
  for (const [key, label] of Object.entries(phaseTitles)) {
    const rowsOut = ((pl.phases as Record<string, Dict[]>)[key] ?? []).slice(0, 10)
      .map((r) => [`${r.id} — ${r.name}`, r.effort === "S" ? "small" : r.effort === "M" ? "medium" : "large", r.residual]);
    if (!rowsOut.length) continue;
    blocks.push({ h2: label } as Block);
    blocks.push({ table: { head: ["Control", "Size", "Residual"], rows: rowsOut } } as Block);
  }
  const evidence = Object.entries(doc.items).filter(([, it]) => it.answer && it.answer !== "na" && (it.evidence || it.owner)).slice(0, 80);
  if (evidence.length) {
    blocks.push({ h2: "Evidence register" } as Block);
    blocks.push({
      table: {
        head: ["Control", "State", "Evidence", "Owner"],
        rows: evidence.map(([cid, it]) => [cid, it.answer as string, it.evidence || "—", it.owner || "—"]),
      },
    } as Block);
  }
  blocks.push({
    callout: "Scores are documented weighting models over synthetic registry data — an educational indicator, not calibrated risk.",
  } as Block);
  return { blocks, outName: `posture-${doc.id}` };
}

// ---------------------------------------------------------------- blast module
export function blastInventoryRows(): Dict[] {
  const reg = registry();
  const out: Dict[] = [{ id: "case-study", name: `Case study — ${reg.title}`, origin: "registry", nodes: reg.components.length + reg.assets.length, edges: 0, builtin: true }];
  for (const inv of builtinInventories()) {
    try {
      const c = BL.canonical(BL.importAny(inv.doc, inv.name));
      out.push({ id: inv.id, name: inv.name, origin: c["origin"], nodes: (c["nodes"] as Dict[]).length, edges: (c["edges"] as Dict[]).length, controls: (c["controls"] as Dict[]).length, file: `${inv.id}.json`, builtin: true });
    } catch {
      out.push({ id: inv.id, name: inv.name, origin: "unreadable", nodes: 0, edges: 0, builtin: true });
    }
  }
  return out;
}

export function loadInventory(id: string): Dict | null {
  if (id === "case-study") return registry().inventory();
  const builtin = builtinInventories().find((b) => b.id === id);
  if (builtin) return BL.canonical(BL.importAny(builtin.doc, builtin.name));
  return null;
}

export async function blastInventory(id: string, user: Principal): Promise<Dict | { error: string }> {
  const inv = loadInventory(id) ?? (await store.getInventory(user.id, id));
  if (!inv) return { error: `inventory '${id}' not found` };
  return { inventory: inv, entries: (inv["nodes"] as Dict[]).filter((n) => n["entry"]).map((n) => n["id"]), matrix: BL.matrix(inv) };
}

export async function blastAnalyze(user: Principal, body: Dict): Promise<Dict | { error: string }> {
  const id = String(body["inventory"] ?? "case-study");
  const inv = loadInventory(id) ?? (await store.getInventory(user.id, id));
  if (!inv) return { error: `inventory '${id}' not found` };
  const analysis = BL.analyze(
    inv,
    (body["entries"] as string[]) ?? undefined,
    (body["working"] as string[]) ?? undefined,
    (body["disabled"] as string[]) ?? undefined,
    (body["cut"] as string[]) ?? undefined,
  );
  if (body["with_matrix"] !== false) analysis["matrix"] = BL.matrix(inv);
  return { analysis };
}

export async function blastImport(user: Principal, body: Dict): Promise<Dict | { error: string }> {
  let raw = body["raw"];
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch (exc) {
      return { error: `not valid JSON: ${(exc as Error).message}` };
    }
  }
  const name = String(body["name"] ?? "imported");
  let inv: Dict;
  try {
    inv = BL.importAny(raw, name);
  } catch (exc) {
    return { error: (exc as Error).message };
  }
  const id = String(inv["id"]);
  await store.saveInventory(id, user.id, name, inv);
  const analysis = BL.analyze(inv);
  return { inventory: inv, analysis, file: `${id}.json` };
}

// ---------------------------------------------------------------- ttx module
export async function ttxList(user: Principal): Promise<Dict> {
  const reg = registry();
  const docs = await store.listSessions(user.id);
  const rows = docs.map((d) => ({
    id: d["id"], client: d["client"], created: d["created"], updated: d["updated"],
    clock: d["clock"], running: d["running"],
    decided: Object.values((d["revealed"] as Dict) ?? {}).filter((v) => (v as Dict)["decided"]).length,
    logs: ((d["logs"] as Dict[]) ?? []).length,
  }));
  const plan0 = TX.buildPlan(reg);
  return {
    plan: { inject_count: plan0.inject_count, objective: plan0.objective, default_minutes: plan0.default_minutes },
    waves: plan0.waves,
    sessions: rows,
  };
}

export async function ttxCreate(user: Principal, body: Dict): Promise<Dict> {
  const reg = registry();
  const doc = TX.createSession(
    reg,
    String(body["client"] ?? "Client"),
    String(body["facilitator"] ?? ""),
    Number(body["duration"] ?? 120),
    Array.isArray(body["participants"]) ? (body["participants"] as string[]) : null,
    String(body["objective"] ?? ""),
  );
  await store.saveSession(doc.id, user.id, doc as unknown as Dict);
  await ttxList(user);
  return { session: doc, scorecard: TX.scorecard(doc, reg) };
}

export async function ttxGet(user: Principal, id: string): Promise<Dict | { error: string }> {
  const reg = registry();
  const doc = (await store.getSession(id, user.id)) as unknown as TX.SessionDoc | null;
  if (!doc) return { error: "session not found", id };
  doc.due = TX.dueInjects(doc);
  doc.current_wave = TX.currentWave(doc);
  return { session: doc, scorecard: TX.scorecard(doc, reg) };
}

export async function ttxAction(user: Principal, id: string, action: string, body: Dict): Promise<Dict | { error: string }> {
  const reg = registry();
  const doc = (await store.getSession(id, user.id)) as unknown as TX.SessionDoc | null;
  if (!doc) return { error: "session not found" };
  switch (action) {
    case "action":
      TX.patchSession(doc, body);
      break;
    case "tick": {
      const clock = Math.max(0, Math.min(Number(body["clock"] ?? doc.clock), doc.duration));
      doc.clock = clock;
      doc.due = TX.dueInjects(doc);
      doc.current_wave = TX.currentWave(doc);
      doc.updated = new Date().toISOString().replace("Z", "+00:00");
      break;
    }
    case "reveal":
      TX.revealInject(doc, String(body["injectId"] ?? ""));
      break;
    case "log":
      TX.addLog(doc, body);
      break;
    case "review":
      TX.reviewWave(doc, String(body["waveId"] ?? ""), body);
      break;
    default:
      return { error: `unknown action ${action}` };
  }
  await store.saveSession(id, user.id, doc as unknown as Dict);
  return { session: doc, scorecard: TX.scorecard(doc, reg) };
}

export async function ttxAar(user: Principal, id: string): Promise<Dict | { error: string }> {
  const reg = registry();
  const doc = (await store.getSession(id, user.id)) as unknown as TX.SessionDoc | null;
  if (!doc) return { error: "session not found" };
  const aar = afterAction(doc, reg);
  const title = `After-action report — ${doc.client}`;
  const subtitle = `Tabletop ${doc.id} · clock ${doc.clock}′ of ${doc.duration}′`;
  const meta = [`facilitator: ${doc.facilitator || "—"}`, `started: ${doc.started ?? "not started"}`, `participants: ${(doc.participants ?? []).length}`];
  const sc = aar.scorecard as Dict;
  const blocks: Array<Block> = [
    {
      stats: [
        { k: "injects decided", v: `${sc.injects_decided}/${sc.injects_total}` },
        { k: "decisions with owner", v: `${sc.decisions_with_owner}/${sc.decisions}` },
        { k: "criteria met", v: `${sc.criteria_met}/${sc.criteria_total}` },
        { k: "readiness", v: `${sc.readiness}%` },
      ] as never,
    } as Block,
  ];
  for (const w of aar.waves as Dict[]) {
    const wv = (doc.wave_review ?? {})[String(w["id"])] ?? {};
    const rvCriteria = (wv["criteria"] as Record<string, boolean>) ?? {};
    blocks.push({ h2: `Wave ${w["number"]} · ${w["title"]}` } as Block);
    if ((w["complications"] as string[]).length) blocks.push({ p: `Complications: ${(w["complications"] as string[]).join("; ")}` } as Block);
    blocks.push({
      table: {
        head: ["Inject", "Decision needed", "Revealed"],
        rows: ((w["injects"] as Dict[]) ?? []).map((i) => [`${i["id"]} ${i["title"]}`, i["decision"], i["revealed"] ? "yes" : "no"]),
      },
    } as Block);
    if (((w["criteria"] as Dict[]) ?? []).length) {
      blocks.push({
        table: {
          head: ["Criterion", "Met"],
          rows: ((w["criteria"] as Dict[]) ?? []).map((c, idx) => [c["text"], rvCriteria[String(idx)] ? "met" : "not met"]),
        },
      } as Block);
    }
    const decisions = (w["decisions"] as Dict[]) ?? [];
    if (decisions.length) {
      blocks.push({
        table: { head: ["Decision", "Owner", "Due"], rows: decisions.map((d) => [d["text"], d["owner"] || "—", d["due"] || "—"]) },
      } as Block);
    }
    const wvNotes = (wv["notes"] as string) ?? "";
    if (wvNotes) blocks.push({ p: `Notes: ${wvNotes}` } as Block);
  }
  if ((aar.decision_log as Dict[]).length) {
    blocks.push({ h2: "Decision log" } as Block);
    blocks.push({
      table: {
        head: ["Clock", "Type", "Text", "Owner", "Due", "Inject"],
        rows: (aar.decision_log as Dict[]).map((l) => [`${l["clock"]}′`, l["kind"], l["text"], l["owner"] || "—", l["due"] || "—", l["injectId"] || "—"]),
      },
    } as Block);
  }
  if ((aar.unexercised_controls as string[]).length) {
    blocks.push({ p: `Controls not exercised: ${(aar.unexercised_controls as string[]).join(", ")}` } as Block);
  }
  blocks.push({ callout: "Readiness measures how well the exercise was run — it is not a security score. Pair it with the control posture report (M2)." } as Block);
  const files = await writeReport(user, `ttx-aar-${doc.id}`, title, subtitle, meta, blocks);
  return { aar, title, files };
}

// ---------------------------------------------------------------- studio module
export async function studioInput(user: Principal, body: Dict): Promise<{ doc: unknown; label: string }> {
  if ("raw" in body && body["raw"] !== undefined) {
    let doc: unknown = body["raw"];
    if (typeof doc === "string") {
      try {
        doc = JSON.parse(doc);
      } catch (exc) {
        doc = { error: (exc as Error).message };
      }
    }
    return { doc, label: String(body["label"] ?? "pasted") };
  }
  if (body["kind"] === "inventory" && body["inventory"]) {
    const inv = loadInventory(String(body["inventory"])) ?? (await store.getInventory(user.id, String(body["inventory"])));
    if (inv) return { doc: inv, label: String(body["inventory"]) };
  }
  return { doc: registryJson(), label: String(body["label"] ?? registry().title) };
}

export async function studioValidate(user: Principal, body: Dict): Promise<Dict> {
  const { doc, label } = await studioInput(user, body);
  return ST.validateAny(doc, label);
}

export async function studioInspect(user: Principal, body: Dict): Promise<Dict> {
  const { doc, label } = await studioInput(user, body);
  return { schema: ST.schemaFor(doc as Dict), label };
}

export async function studioGenerate(user: Principal, body: Dict): Promise<Dict> {
  const { doc, label } = await studioInput(user, body);
  const integrity = ST.validateAny(doc, label);
  const arts = ST.generateArtifacts(doc as Dict, (body["kinds"] as string[]) ?? undefined);
  for (const a of arts) {
    await store.putExport(user.id, a.file, ST.ARTIFACTS[a.key].mime, a.content);
  }
  return {
    artefacts: arts.map(({ key, name, file, size, preview }) => ({ key, name, file, size, preview })),
    label,
    integrity: { passed: integrity.passed, findings: (integrity.findings as unknown[]).slice(0, 12) },
  };
}

// ---------------------------------------------------------------- exports
export async function writeReport(
  user: Principal,
  outName: string,
  title: string,
  subtitle: string,
  meta: string[],
  blocks: Array<Block>,
): Promise<Array<{ fmt: string; file: string }>> {
  const { renderHtml, renderMarkdown, renderCsv } = await import("@/lib/engine/report");
  const html = renderHtml(title, subtitle, meta, blocks);
  const md = renderMarkdown(title, subtitle, meta, blocks);
  const csv = renderCsv(blocks);
  await store.putExport(user.id, `${outName}.html`, "text/html", html);
  await store.putExport(user.id, `${outName}.md`, "text/markdown", md);
  await store.putExport(user.id, `${outName}.csv`, "text/csv", csv);
  return [
    { fmt: "html", file: `${outName}.html` },
    { fmt: "md", file: `${outName}.md` },
    { fmt: "csv", file: `${outName}.csv` },
  ];
}

export async function exportsList(user: Principal): Promise<Dict> {
  const files = await store.listExports(user.id);
  return {
    files: files.map((f) => ({
      file: f.name, size: f.size,
      kind: f.name.includes(".") ? f.name.split(".").pop() : "bin",
      at: f.createdAt,
    })),
  };
}

export async function exportFile(user: Principal, name: string) {
  return store.getExport(user.id, name);
}


// ================================================================ threat atlas
export function threatsPayload(): Dict {
  const reg = registry();
  const control = (id: string): Dict => {
    const c = reg.index[id] ?? {};
    return { id, name: (c["name"] as string) ?? id, category: (c["category"] as string) ?? "", types: (c["types"] as string[]) ?? [] };
  };
  const threats = reg.threats.map((t) => ({
    id: t["id"],
    title: t["title"],
    description: t["description"],
    defensiveNotes: (t["defensiveNotes"] as string) ?? "",
    domain: (t["domain"] as string) ?? (t["category"] as string) ?? "general",
    isAi: reg.typeOf[String(t["id"])] === "aiThreats",
    stageIds: (t["stageIds"] as string[]) ?? [],
    controls: ((t["controlIds"] as string[]) ?? []).map(control),
    frameworks: ((t["frameworkMappings"] as Dict[]) ?? []).map((m) => ({
      framework: m["framework"], item: m["item"], note: m["note"],
    })),
  }));
  const frameworks: Record<string, number> = {};
  for (const t of threats) for (const f of t.frameworks as Dict[]) frameworks[String(f.framework)] = (frameworks[String(f.framework)] ?? 0) + 1;
  const byStage: Record<string, number> = {};
  for (const t of threats) for (const sid of t.stageIds as string[]) byStage[sid] = (byStage[sid] ?? 0) + 1;
  return {
    threats,
    frameworks: Object.fromEntries(Object.entries(frameworks).sort(([a], [b]) => a.localeCompare(b))),
    domains: [...new Set(threats.map((t) => t.domain as string))].sort(),
    by_stage: byStage,
    stages: reg.chainSummary().stages,
  };
}

// ================================================================ defense graph
export function graphPayload(): Dict {
  const reg = registry();
  const g = (reg.doc["graph"] as Dict) ?? {};
  const controlName = (id: string) => String((reg.index[id] ?? {})["name"] ?? id);
  const interrupts = ((g["interrupts"] as Dict[]) ?? []).map((i) => ({
    controlId: i["controlId"], controlName: controlName(String(i["controlId"])),
    attackEdge: i["attackEdge"], note: i["note"],
  }));
  const byStage: Record<string, string[]> = {};
  for (const d of (g["defenseNodes"] as Dict[]) ?? []) {
    const sid = String(d["stageId"] ?? "");
    (byStage[sid] ??= []).push(String(d["id"]));
  }
  return {
    attackNodes: (g["attackNodes"] as Dict[]) ?? [],
    attackEdges: (g["attackEdges"] as Dict[]) ?? [],
    defenseNodes: (g["defenseNodes"] as Dict[]) ?? [],
    defenseEdges: (g["defenseEdges"] as Dict[]) ?? [],
    interrupts,
    defense_by_stage: byStage,
    stages: reg.chainSummary().stages,
    controls: reg.controls.map((c) => ({ id: c["id"], name: c["name"], category: c["category"], types: c["types"] ?? [], stageIds: c["stageIds"] ?? [], summary: c["summary"] ?? "" })),
  };
}

// ================================================================ curriculum (labs / chapters / exercises / objectives)
export function curriculumPayload(): Dict {
  const reg = registry();
  const doc = reg.doc;
  const stageLabel = (sid: string) => `${reg.stageRank(sid) <= 12 ? String(reg.stageRank(sid)).padStart(2, "0") : sid} · ${reg.stageLabel(sid)}`;
  const pub = (doc["publications"] as Dict) ?? {};
  const book = (pub["book"] as Dict) ?? {};
  const wrap = (sid: string) => ({ id: sid, label: stageLabel(sid) });
  return {
    objectives: ((doc["objectives"] as Dict[]) ?? []).map((o) => ({ ...o, stages: ((o["stageIds"] as string[]) ?? []).map(wrap) })),
    chapters: ((book["chapters"] as Dict[]) ?? []).map((c) => ({ ...c, book: book["title"], stages: ((c["stageIds"] as string[]) ?? []).map(wrap) })),
    labs: ((doc["labs"] as Dict[]) ?? []).map((l) => ({ ...l, stages: ((l["stageIds"] as string[]) ?? []).map(wrap) })),
    tutorials: ((pub["tutorials"] as Dict[]) ?? []),
    exercises: ((doc["exercises"] as Dict[]) ?? []).map((e) => ({ ...e, stages: ((e["stageIds"] as string[]) ?? []).map(wrap) })),
    training: pub["training"] ?? {},
    workbook: pub["workbook"] ?? {},
    stages: reg.chainSummary().stages,
  };
}

// ================================================================ SOC investigations
export function investigationsPayload(): Dict {
  const reg = registry();
  const scenario = (id: string) => {
    const s = reg.index[id] ?? {};
    return { id, name: (s["name"] as string) ?? id, description: (s["description"] as string) ?? "", anomaly: (s["anomalyDescription"] as string) ?? "", baseline: (s["normalBaseline"] as string) ?? "" };
  };
  const detection = (id: string) => {
    const d = reg.index[id] ?? {};
    return { id, title: (d["title"] as string) ?? id, hypothesis: (d["hypothesis"] as string) ?? "" };
  };
  const items = ((reg.doc["socInvestigations"] as Dict[]) ?? []).map((inv) => ({
    id: inv["id"], number: inv["number"], name: inv["name"], description: inv["description"],
    stages: ((inv["stageIds"] as string[]) ?? []).map((sid) => ({ id: sid, label: reg.stageLabel(sid), n: reg.stageRank(sid) })),
    scenarios: ((inv["telemetryScenarioIds"] as string[]) ?? []).map(scenario),
    detections: ((inv["detectionIds"] as string[]) ?? []).map(detection),
    objectives: (inv["objectives"] as string[]) ?? [],
    questions: (inv["guidedQuestions"] as string[]) ?? [],
    solutionRef: inv["solutionRef"] ?? "",
  }));
  return { investigations: items, stages: reg.chainSummary().stages };
}

// ================================================================ resilience simulations
export function resiliencePayload(): Dict {
  const reg = registry();
  const doc = reg.doc;
  const res = (doc["resilience"] as Dict) ?? {};
  const component = (id: string) => {
    const c = reg.index[id] ?? {};
    return { id, name: (c["name"] as string) ?? id, type: (c["type"] as string) ?? "", trustZone: (c["trustZone"] as string) ?? "" };
  };
  const control = (id: string) => {
    const c = reg.index[id] ?? {};
    return { id, name: (c["name"] as string) ?? id, category: (c["category"] as string) ?? "", types: (c["types"] as string[]) ?? [] };
  };
  return {
    scenarios: ((res["scenarios"] as Dict[]) ?? []).map((s) => ({
      id: s["id"], name: s["name"], failureDescription: s["failureDescription"],
      components: ((s["componentIds"] as string[]) ?? []).map(component),
      controls: ((s["relevantControlIds"] as string[]) ?? []).map(control),
      expectedExposure: s["expectedExposure"],
      stages: ((s["stageIds"] as string[]) ?? []).map((sid) => ({ id: sid, label: reg.stageLabel(sid), n: reg.stageRank(sid) })),
    })),
    presets: (res["presets"] as Dict[]) ?? [],
    assumptions: (res["assumptions"] as string[]) ?? [],
    trustBoundaries: ((doc["trustBoundaries"] as Dict[]) ?? []),
    components: reg.components.map((c) => ({ id: c["id"], name: c["name"], type: c["type"] ?? "", trustZone: c["trustZone"] ?? "", criticality: c["criticality"] ?? "" })),
  };
}

// ================================================================ glossary / references / omissions / publications
export function glossaryPayload(): Dict {
  const reg = registry();
  const doc = reg.doc;
  return {
    glossary: (doc["glossary"] as Dict[]) ?? [],
    references: (doc["references"] as Dict[]) ?? [],
    omissions: (doc["omissions"] as Dict[]) ?? [],
    publications: (doc["publications"] as Dict) ?? {},
    meta: reg.meta,
  };
}

// ================================================================ rule sandbox
export function sandboxPayload(): Dict {
  const reg = registry();
  const bundle = rulesBundle();
  const all = events();
  const sampleFor = new Map<string, Event>();
  for (const e of all) {
    const t = String(e["event_type"] ?? "");
    if (!sampleFor.has(t)) sampleFor.set(t, e); // first occurrence per type is a baseline event
    if (!/^corr-s/.test(String(e["correlation_id"] ?? ""))) continue;
    const key = `attack:${t}`;
    if (!sampleFor.has(key)) sampleFor.set(key, e);
  }
  const samples: Dict = {};
  const attackSamples: Dict = {};
  for (const [k, v] of sampleFor) {
    if (k.startsWith("attack:")) attackSamples[k.slice(7)] = { ...v, event_id: "sandbox-attack-sample" };
    else samples[k] = { ...v, event_id: "sandbox-baseline-sample" };
  }
  return {
    telemetry: reg.telemetryEvents.map((e) => ({ id: e["id"], name: e["name"], source: e["source"], fields: e["fields"] ?? [], stageIds: e["stageIds"] ?? [] })),
    stages: reg.chainSummary().stages,
    rules: bundle.rules.map((r) => ({ id: r.id, title: r.title, severity: r.severity, sources: r.sources, logic: r.logic, hypothesis: r.description })),
    lists: referenceLists(),
    samples,
    attack_samples: attackSamples,
  };
}

export function sandboxEvaluate(event: Event): Dict | { error: string } {
  if (!event || typeof event !== "object") return { error: "event must be a JSON object" };
  if (!event["event_type"]) return { error: "event needs an event_type, e.g. TELEM-008" };
  const bundle = rulesBundle();
  const result = evalEvent(bundle.rules as never, event, referenceLists());
  const scenario = /^corr-s(\d+)-/.test(String(event["correlation_id"] ?? "")) ? "correlation_id marks this as an attack event" : "no attack correlation — treated as baseline";
  return { ...result, note: scenario, event };
}
