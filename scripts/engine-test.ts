/** Golden test: TS engine outputs vs the Python engine's expected.json. */
import { readFileSync } from "node:fs";
import registryDoc from "../src/data/enterprise-defense.json";
import listsDoc from "../src/data/lists.json";
import telemetryDoc from "../src/data/soc-lab.json";
import invAgents from "../src/data/inventories/northlake-retail-agents.json";
import invTerraform from "../src/data/inventories/acme-saas-terraform.json";
import invMcp from "../src/data/inventories/mcp-platform-manifest.json";
import { Registry } from "../src/lib/engine/registry";
import { factory, buildRule, render } from "../src/lib/engine/rules";
import { parseLogic } from "../src/lib/engine/rulelogic";
import { verifyAll } from "../src/lib/engine/verify";
import * as PO from "../src/lib/engine/posture";
import * as BL from "../src/lib/engine/blast";
import * as TX from "../src/lib/engine/ttx";
import * as ST from "../src/lib/engine/studio";

const expected = JSON.parse(readFileSync("/tmp/expected.json", "utf8")) as Record<string, unknown>;

const reg = new Registry(registryDoc as never, "bundled", "enterprise-defense");
const events = telemetryDoc as unknown as Array<Record<string, unknown>>;
const lists = Object.fromEntries(Object.entries(listsDoc as Record<string, unknown>).filter(([k]) => !k.startsWith("_"))) as Record<string, string[]>;

let pass = 0, fail = 0;
const failures: string[] = [];

function norm(x: unknown): unknown {
  const stamp = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
  const idStamp = /-(\d{8}T\d{4})/;
  if (typeof x === "string") return x.replace(stamp, "<TS>").replace(idStamp, "-<TS>");
  if (Array.isArray(x)) return x.map(norm);
  if (x && typeof x === "object") {
    return Object.keys(x as Record<string, unknown>).sort()
      .map((k) => [k, norm((x as Record<string, unknown>)[k])]);
  }
  return x;
}

function check(name: string, actual: unknown, exp: unknown): void {
  const a = JSON.stringify(norm(actual));
  const e = JSON.stringify(norm(exp));
  if (a === e) {
    pass++;
  } else {
    fail++;
    failures.push(`✗ ${name}\n    expected: ${e.slice(0, 400)}\n    actual:   ${a.slice(0, 400)}`);
  }
}

// parse
for (const detId of ["DETECT-001", "DETECT-002", "DETECT-005", "DETECT-009", "DETECT-012"]) {
  const det = (registryDoc as unknown as Record<string, Array<Record<string, unknown>>>)["detections"].find((d) => d["id"] === detId)!;
  check(`parse:${detId}`, parseLogic(det), expected[`parse:${detId}`]);
}

// rules + renders
const bundle = factory(reg.detections, reg.telemetryEvents);
check("rules:summary", bundle.summary, expected["rules:summary"]);
for (const rid of ["DETECT-001", "DETECT-002", "DETECT-005", "DETECT-009"]) {
  const rule = bundle.rules.find((r) => r.id === rid)!;
  for (const d of ["sigma", "spl", "esql", "kql"]) {
    check(`render:${rid}:${d}`, render(rule, d), (expected[`render:${rid}:${d}`] as string));
  }
}

// verification
const v = verifyAll(bundle.rules, events, lists);
check("verify:summary", v.summary, expected["verify:summary"]);
check(
  "verify:results",
  v.results.map((r) => ({ ruleId: r.ruleId, status: r.status, hits_total: r.hits_total, hits_attack: r.hits_attack, hits_baseline: r.hits_baseline, precision: r.precision, scenarios_proven: r.scenarios_proven })),
  expected["verify:results"],
);
check("verify:crosscheck", v.crosscheck, expected["verify:crosscheck"]);

// registry
check("registry:weights", Object.fromEntries(reg.controls.map((c) => [String(c["id"]), reg.controlWeight(c)])), expected["registry:weights"]);
check("registry:chain", reg.chainSummary(), expected["registry:chain"]);

// posture
const demoPath = "/tmp/extract/chainforge-src/deploy-data/assessments/northlake-retail-demo-20261229194141.json";
const demo = JSON.parse(readFileSync(demoPath, "utf8")) as unknown as PO.AssessmentDoc;
check("posture:score", PO.score(demo, reg), expected["posture:score"]);
check("posture:plan_totals", (PO.plan(demo, reg) as Record<string, unknown>)["totals"], (expected["posture:plan_totals"] as Record<string, unknown>));

// blast
const inv = reg.inventory() as unknown as Record<string, unknown>;
const caseA = BL.analyze(inv);
check(
  "blast:case",
  Object.fromEntries(["radius", "baseline_radius", "exposure", "reachable", "worst_case_entry", "entries"].map((k) => [k, caseA[k]])),
  expected["blast:case"],
);
const nl = BL.canonical(BL.importAny(invAgents as never, "northlake"));
const nlA = BL.analyze(nl);
check(
  "blast:northlake",
  Object.fromEntries(["radius", "baseline_radius", "exposure", "reachable", "worst_case_entry"].map((k) => [k, nlA[k]])),
  expected["blast:northlake"],
);
const tf = BL.canonical(BL.importAny(invTerraform as never, "acme"));
const tfA = BL.analyze(tf);
check(
  "blast:acme",
  Object.fromEntries(["radius", "baseline_radius", "exposure", "reachable"].map((k) => [k, tfA[k]])),
  expected["blast:acme"],
);
check("blast:gains_case", caseA["gains"], expected["blast:gains_case"]);

// ttx
const plan = TX.buildPlan(reg);
check("ttx:inject_count", plan.inject_count, expected["ttx:inject_count"]);
check("ttx:wave_count", (plan.waves as unknown[]).length, expected["ttx:wave_count"]);
const sess = TX.createSession(reg, "Golden Test", "facilitator", 120, ["Alice", "Bob"], "");
TX.patchSession(sess, { action: "start", clock: 30 });
TX.revealInject(sess, "TTX-001");
TX.addLog(sess, { kind: "decision", text: "Isolate the broker", owner: "CISO", injectId: "TTX-001" });
TX.reviewWave(sess, "TTXW-1", { outcome_rating: "strong", criteria: { "0": true, "1": false, "2": true } });
check(
  "ttx:session",
  Object.fromEntries(["id", "clock", "running", "started", "due", "current_wave", "timeline"].map((k) => [k, sess[k]])),
  (expected["ttx:session"] as Record<string, unknown>),
);
check("ttx:scorecard", TX.scorecard(sess, reg), expected["ttx:scorecard"]);

// studio
const stVal = ST.validateAny(registryDoc, "registry");
check("studio:validate", Object.fromEntries(["passed", "kind", "by_severity", "graph_stats"].map((k) => [k, stVal[k]])), expected["studio:validate"]);
const mcp = BL.canonical(BL.importAny(invMcp as never, "mcp"));
const stMcp = ST.validateAny(mcp, "mcp");
check("studio:validate_mcp", Object.fromEntries(["passed", "kind", "by_severity"].map((k) => [k, stMcp[k]])), expected["studio:validate_mcp"]);
check("studio:counts", Object.keys(ST.ARTIFACTS).length, (expected["studio:counts"] as Record<string, unknown>)["artifacts"]);

console.log(`\n${pass} passed, ${fail} failed`);
if (failures.length) {
  console.log(failures.slice(0, 12).join("\n"));
  process.exit(1);
}
