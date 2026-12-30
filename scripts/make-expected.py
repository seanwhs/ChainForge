"""Generate expected outputs from the ORIGINAL Python engine for golden-testing the TS port.

Run from OUTSIDE the extracted source tree:
    python3 -I /tmp/chainforge-next/scripts/make-expected.py /tmp/extract/chainforge-src /tmp/expected.json
"""
import json
import sys
from pathlib import Path

SRC = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2])

sys.path.insert(0, str(SRC))

from chainforge import registry as RG, rulelogic as RL, rules as RU, verify as VF  # noqa: E402
from chainforge import posture as PO, blast as BL, ttx as TX, studio as ST  # noqa: E402

reg = RG.load()
events = VF.load_events()
lists = {k: v for k, v in json.load(open(SRC / "data" / "lists.json")).items() if not k.startswith("_")}

expected = {}

# parser
for det_id in ("DETECT-001", "DETECT-002", "DETECT-005", "DETECT-009", "DETECT-012"):
    det = next(d for d in reg.detections if d["id"] == det_id)
    expected[f"parse:{det_id}"] = RL.parse_logic(det)

# rules + renders
bundle = RU.factory(reg)
expected["rules:summary"] = bundle["summary"]
for rid in ("DETECT-001", "DETECT-002", "DETECT-005", "DETECT-009"):
    rule = next(r for r in bundle["rules"] if r["id"] == rid)
    for d in ("sigma", "spl", "esql", "kql"):
        expected[f"render:{rid}:{d}"] = RU.render(rule, d)

# verification
v = VF.verify_all(bundle["rules"], events, lists)
expected["verify:summary"] = v["summary"]
expected["verify:results"] = [
    {k: r[k] for k in ("ruleId", "status", "hits_total", "hits_attack", "hits_baseline", "precision", "scenarios_proven")}
    for r in v["results"]
]
expected["verify:crosscheck"] = v["crosscheck"]

# registry weights + chain
expected["registry:weights"] = {c["id"]: reg.control_weight(c) for c in reg.controls}
expected["registry:chain"] = reg.chain_summary()

# posture scoring on the shipped demo assessment
demo = json.load(open(SRC / "deploy-data" / "assessments" / "northlake-retail-demo-20261229194141.json"))
expected["posture:score"] = PO.score(demo, reg)
expected["posture:plan_totals"] = PO.plan(reg, demo)["totals"]

# blast
inv = reg.inventory()
expected["blast:case"] = {k: v for k, v in BL.analyze(inv).items()
                          if k in ("radius", "baseline_radius", "exposure", "reachable", "worst_case_entry", "entries")}
nl = BL.canonical(BL.import_any(json.load(open(SRC / "data" / "inventories" / "northlake-retail-agents.json")), "northlake"))
expected["blast:northlake"] = {k: v for k, v in BL.analyze(nl).items()
                               if k in ("radius", "baseline_radius", "exposure", "reachable", "worst_case_entry")}
tf = BL.canonical(BL.import_any(json.load(open(SRC / "data" / "inventories" / "acme-saas-terraform.json")), "acme"))
expected["blast:acme"] = {k: v for k, v in BL.analyze(tf).items()
                          if k in ("radius", "baseline_radius", "exposure", "reachable")}
expected["blast:gains_case"] = BL.analyze(inv)["gains"]

# ttx
plan = TX.build_plan(reg)
expected["ttx:inject_count"] = plan["inject_count"]
expected["ttx:wave_count"] = len(plan["waves"])
sess = TX.create(reg, "Golden Test", "facilitator", 120, ["Alice", "Bob"], "")
TX.patch(sess, {"action": "start", "clock": 30})
TX.reveal(sess, "TTX-001")
TX.add_log(sess, {"kind": "decision", "text": "Isolate the broker", "owner": "CISO", "injectId": "TTX-001"})
TX.review_wave(sess, "TTXW-1", {"outcome_rating": "strong", "criteria": {"0": True, "1": False, "2": True}})
expected["ttx:session"] = {k: sess[k] for k in ("id", "clock", "running", "started", "due", "current_wave", "timeline")}
expected["ttx:scorecard"] = TX.scorecard(sess, reg)

# studio
expected["studio:validate"] = {k: v for k, v in ST.validate_any(reg.doc, "registry").items()
                               if k in ("passed", "kind", "by_severity", "graph_stats")}
mcp = json.load(open(SRC / "data" / "inventories" / "mcp-platform-manifest.json"))
expected["studio:validate_mcp"] = {k: v for k, v in ST.validate_any(BL.canonical(BL.import_any(mcp, "mcp")), "mcp").items()
                                   if k in ("passed", "kind", "by_severity")}
expected["studio:counts"] = {k: len(list(ST.ARTIFACTS)) for k in ["artifacts"]}

OUT.write_text(json.dumps(expected, indent=1, default=str))
print(f"wrote {OUT} with {len(expected)} golden sections")
