/**
 * Canonical-registry loader and indexes — port of chainforge/registry.py.
 * One registry drives every module.
 */
import { ASSET_CLASS, CRIT_FROM_CLASS, slug, dedupeEdges } from "./util";

export type Dict = Record<string, unknown>;

export const ENTITY_KEYS = [
  "components", "trustBoundaries", "assets", "controls", "labs", "exercises", "objectives",
  "references", "glossary", "socInvestigations", "stages", "omissions", "telemetryEvents",
  "telemetryScenarios", "detections", "threats", "aiThreats", "ttxWaves", "ttxInjects",
] as const;

export class Registry {
  doc: Dict;
  source: string;
  title: string;
  label: string;
  byType: Record<string, Dict[]> = {};
  extraTypes: string[] = [];
  index: Record<string, Dict> = {};
  typeOf: Record<string, string> = {};

  stages: Dict[];
  controls: Dict[];
  detections: Dict[];
  telemetryEvents: Dict[];
  telemetryScenarios: Dict[];
  socInvestigations: Dict[];
  components: Dict[];
  assets: Dict[];
  ttxWaves: Dict[];
  ttxInjects: Dict[];
  threats: Dict[];
  meta: Dict;

  controlsByStage: Record<string, Dict[]> = {};
  controlsByCategory: Record<string, Dict[]> = {};
  threatsByControl: Record<string, Dict[]> = {};
  detectionsByControl: Record<string, Dict[]> = {};
  detectionsByStage: Record<string, Dict[]> = {};
  frameworkIndex: Record<string, Dict[]> = {};
  telemetryByStage: Record<string, Dict[]> = {};

  constructor(doc: Dict, source = "inline", label?: string) {
    this.doc = doc;
    this.source = source;
    const meta = (doc["meta"] as Dict) ?? {};
    this.title = (meta["title"] as string) || label || slug(source);
    this.label = label || this.title;
    this.meta = meta;
    for (const k of ENTITY_KEYS) this.byType[k] = [...(((doc[k] as Dict[]) ?? []))];
    this.extraTypes = Object.keys(doc).filter(
      (k) => !ENTITY_KEYS.includes(k as never) && Array.isArray(doc[k]) && (doc[k] as Dict[]).length > 0 &&
        typeof (doc[k] as Dict[])[0] === "object" && (doc[k] as Dict[])[0] !== null && "id" in (doc[k] as Dict[])[0],
    );
    for (const k of this.extraTypes) this.byType[k] ??= doc[k] as Dict[];

    for (const items of Object.values(this.byType)) {
      for (const item of items) {
        if (item && typeof item === "object" && item["id"]) this.index[String(item["id"])] = item;
      }
    }
    for (const [k, items] of Object.entries(this.byType)) {
      for (const item of items) {
        if (item && typeof item === "object" && item["id"]) this.typeOf[String(item["id"])] = k;
      }
    }

    this.stages = (doc["stages"] as Dict[]) ?? [];
    this.controls = (doc["controls"] as Dict[]) ?? [];
    this.detections = (doc["detections"] as Dict[]) ?? [];
    this.telemetryEvents = (doc["telemetryEvents"] as Dict[]) ?? [];
    this.telemetryScenarios = (doc["telemetryScenarios"] as Dict[]) ?? [];
    this.socInvestigations = (doc["socInvestigations"] as Dict[]) ?? [];
    this.components = (doc["components"] as Dict[]) ?? [];
    this.assets = (doc["assets"] as Dict[]) ?? [];
    this.ttxWaves = (doc["ttxWaves"] as Dict[]) ?? [];
    this.ttxInjects = (doc["ttxInjects"] as Dict[]) ?? [];
    this.threats = [...(((doc["aiThreats"] as Dict[]) ?? [])), ...(((doc["threats"] as Dict[]) ?? []))];
    this.buildIndexes();
  }

  stageRiskWeight(stageId: string): number {
    const stage = this.index[stageId] ?? {};
    const vals = (((stage["assetIds"] as string[]) ?? [])).map(
      (a) => ASSET_CLASS[String((this.index[a] ?? {})["classification"] ?? "")] ?? 0,
    );
    if (vals.length && Math.max(...vals) > 0) return Math.max(...vals);
    return Math.min(8, 2 + this.stageRank(stageId));
  }

  private buildIndexes(): void {
    for (const c of this.controls) {
      for (const sid of (c["stageIds"] as string[]) ?? []) (this.controlsByStage[sid] ??= []).push(c);
      (this.controlsByCategory[String(c["category"] ?? "UNCATEGORISED")] ??= []).push(c);
    }
    for (const t of this.threats) {
      for (const cid of (t["controlIds"] as string[]) ?? []) (this.threatsByControl[cid] ??= []).push(t);
    }
    for (const d of this.detections) {
      for (const cid of (d["controlIds"] as string[]) ?? []) (this.detectionsByControl[cid] ??= []).push(d);
      for (const sid of (d["stageIds"] as string[]) ?? []) (this.detectionsByStage[sid] ??= []).push(d);
    }
    for (const item of [...this.controls, ...this.threats]) {
      for (const m of (item["frameworkMappings"] as Dict[]) ?? []) {
        (this.frameworkIndex[String(m["framework"] ?? "other")] ??= []).push({
          item: m["item"], note: m["note"], sourceId: item["id"],
          name: item["name"] ?? item["title"],
        });
      }
    }
    for (const ev of this.telemetryEvents) {
      for (const sid of (ev["stageIds"] as string[]) ?? []) (this.telemetryByStage[sid] ??= []).push(ev);
    }
  }

  stageRank(stageId: string): number {
    const i = this.stages.findIndex((s) => s["id"] === stageId);
    return i === -1 ? 99 : i + 1;
  }

  stageLabel(stageId: string): string {
    const s = this.index[stageId] ?? {};
    return (s["shortTitle"] as string) || (s["title"] as string) || stageId;
  }

  controlWeight(control: Dict): number {
    const exposure = (this.threatsByControl[String(control["id"])]?.length ?? 0) + 1;
    const stageValues = ((control["stageIds"] as string[]) ?? []).map((sid) => this.stageRiskWeight(sid));
    const peak = stageValues.length ? Math.max(...stageValues) : 2;
    const breadth = 1 + 0.15 * Math.max(0, stageValues.length - 1);
    return Math.round(exposure * peak * breadth * 100) / 100;
  }

  chainSummary(): { stages: Dict[]; total_stages: number } {
    const out: Dict[] = [];
    for (const s of this.stages) {
      const sid = String(s["id"]);
      const controls = this.controlsByStage[sid] ?? [];
      const ctrls = (s["controls"] as Dict) ?? {};
      out.push({
        id: sid,
        n: this.stageRank(sid),
        label: this.stageLabel(sid),
        failure_category: (s["failureCategory"] as string) ?? "",
        risk: this.stageRiskWeight(sid),
        controls: controls.length,
        preventive: ((ctrls["preventive"] as string[]) ?? []).length,
        detections: (this.detectionsByStage[sid] ?? []).length,
        telemetry: (this.telemetryByStage[sid] ?? []).length,
        stage_summary: String(s["summary"] ?? "").slice(0, 180),
      });
    }
    return { stages: out, total_stages: out.length };
  }

  counts(): Record<string, number> {
    return Object.fromEntries(Object.entries(this.byType).filter(([, v]) => v.length).map(([k, v]) => [k, v.length]));
  }

  /** Case-study inventory in the blast module's neutral schema. */
  inventory(): Dict {
    const nodes: Dict[] = [];
    for (const c of this.components) {
      nodes.push({
        id: c["id"], name: (c["name"] as string) ?? c["id"],
        kind: (c["type"] as string) ?? "service", zone: (c["trustZone"] as string) ?? "unzoned",
        criticality: String(c["criticality"] ?? "medium").toLowerCase(),
        stages: (c["stageIds"] as string[]) ?? [], entry: ["user", "external", "internet"].includes(String(c["type"])),
        dependsOn: (c["dependsOn"] as string[]) ?? [], note: (c["description"] as string) ?? "",
      });
    }
    for (const a of this.assets) {
      nodes.push({
        id: a["id"], name: (a["name"] as string) ?? a["id"], kind: "data-store",
        zone: (a["trustZone"] as string) || "data zone",
        criticality: CRIT_FROM_CLASS[String(a["classification"] ?? "").toLowerCase()] ?? "high",
        stages: (a["stageIds"] as string[]) ?? [], entry: false, dependsOn: [],
        note: `classification: ${a["classification"] ?? "unspecified"}`,
      });
    }
    const byStage: Record<string, string[]> = {};
    for (const n of nodes) {
      for (const sid of (n["stages"] as string[]) ?? []) (byStage[sid] ??= []).push(String(n["id"]));
    }
    const edges: Dict[] = [];
    for (const n of nodes) {
      for (const dep of (n["dependsOn"] as string[]) ?? []) {
        edges.push({ id: `${dep}->${n["id"]}:dep`, from: dep, to: n["id"], type: "trust", label: "inherits identity / authority" });
      }
    }
    const ordered = Object.keys(byStage).sort((a, b) => this.stageRank(a) - this.stageRank(b));
    for (let i = 0; i < ordered.length - 1; i++) {
      const a = ordered[i], b = ordered[i + 1];
      for (const src of byStage[a] ?? []) {
        for (const dst of byStage[b] ?? []) {
          if (src !== dst) edges.push({ id: `${src}->${dst}:chain`, from: src, to: dst, type: "chain", label: `enables ${b}` });
        }
      }
    }
    const controls: Dict[] = this.controls.map((c) => {
      const preventive = ((c["types"] as string[]) ?? []).includes("preventive");
      const severs = preventive
        ? [...new Set((((c["stageIds"] as string[]) ?? []).flatMap((sid) => byStage[sid] ?? [])))].sort()
        : [];
      return { id: c["id"], name: c["name"], category: c["category"], types: c["types"] ?? [], severs, stages: c["stageIds"] ?? [] };
    });
    return {
      id: "case-study", name: `${this.title} — case study`, origin: "registry",
      nodes, edges: dedupeEdges(edges), controls,
      model_notes: [
        "Stage-progression edges are derived from the registry's twelve-stage chain, not observed traffic.",
        "Only preventive controls sever edges; detective/response controls reduce dwell time instead.",
        "Weights: low 1 / medium 2 / high 4 / critical 8 — an educational indicator, not calibrated risk.",
      ],
    };
  }
}
