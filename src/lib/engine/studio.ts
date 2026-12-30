/**
 * Registry Studio: integrity validation + artifact generators.
 * Faithful port of chainforge/studio.py.
 */
import { slug } from "./util";

export type Dict = Record<string, unknown>;

export interface Finding {
  severity: string; code: string; message: string; location: string;
}

export function validateAny(doc0: unknown, label = "registry"): Dict {
  const findings: Finding[] = [];
  const flag = (sev: string, code: string, msg: string, loc = "") => findings.push({ severity: sev, code, message: msg, location: loc });
  const doc = doc0 as Dict;
  if (!doc || typeof doc !== "object" || Array.isArray(doc) || !Object.keys(doc).length) {
    flag("critical", "EMPTY", "Document is empty or not a JSON object", label);
    return { label, kind: "invalid", findings, passed: false, counts: {}, graph_stats: { ids: 0, edges: 0 } };
  }

  const kind = ("nodes" in doc && "edges" in doc) ? "inventory" : "registry";
  const ids = new Set<string>();
  const refFields = /[Ii]ds$/;
  const refKeys = new Set(["dependsOn", "severs", "hosts", "targets", "logSources", "eventIds", "controlIds",
    "stageIds", "componentIds", "assetIds", "threatIds", "aiThreatIds", "injectIds",
    "trustBoundaryIds", "detectionIds", "telemetryScenarioIds", "labIds", "referenceIds"]);
  const softRefKeys = new Set(["chapterIds", "solutionRef", "referenceIds"]);
  const nonRefs = new Set(["skip", "types", "layers"]);
  const skipCollections = new Set(["frameworkMappings", "mappings", "fields", "rootCauses", "expectedDiscussion",
    "verification", "objectives", "guidedQuestions", "complications", "criteria"]);

  const deepIds = (obj: unknown) => {
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      if (typeof (obj as Dict)["id"] === "string") ids.add((obj as Dict)["id"] as string);
      for (const v of Object.values(obj)) deepIds(v);
    } else if (Array.isArray(obj)) {
      for (const v of obj) deepIds(v);
    }
  };
  deepIds(doc);

  const dupAndRefs = (items: unknown[], where: string) => {
    const seen = new Set<string>();
    (items ?? []).forEach((it0, i) => {
      const it = it0 as Dict;
      if (!it || typeof it !== "object" || Array.isArray(it)) return;
      const iid = it["id"] ?? it["name"];
      if (iid) {
        if (seen.has(String(iid))) flag("critical", "DUPLICATE_ID", `id '${iid}' declared twice in ${where}`, `${where}[${i}]`);
        seen.add(String(iid));
      }
      for (const [k, v] of Object.entries(it)) {
        if (nonRefs.has(k)) continue;
        if (!Array.isArray(v) || !v.length || typeof v[0] !== "string") continue;
        if (!(refFields.test(k) || refKeys.has(k))) continue;
        for (const ref of v) {
          if (ref && !ids.has(ref)) {
            const soft = softRefKeys.has(k);
            flag(soft ? "medium" : "high", "UNKNOWN_REF",
              `${k} -> '${ref}' is not a declared id in this document`,
              `${where}[${i}].${k}`);
          }
        }
      }
    });
  };

  const walk = (obj: unknown, path = "") => {
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      for (const [key, val] of Object.entries(obj)) {
        if (skipCollections.has(key)) continue;
        if (Array.isArray(val) && val.length && val.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
          dupAndRefs(val, path ? `${path}.${key}` : key);
        } else if (val && typeof val === "object" && !Array.isArray(val)) {
          walk(val, path ? `${path}.${key}` : key);
        }
      }
    }
  };
  walk(doc, "");

  const isEdge = (obj: unknown) => {
    const o = obj as Dict;
    return Boolean(o && typeof o === "object" && !Array.isArray(o) &&
      (("from" in o) || ("source" in o)) && (("to" in o) || ("target" in o)));
  };
  const walkEdges = (obj: unknown, path = "") => {
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      for (const [key, val] of Object.entries(obj)) {
        if (Array.isArray(val) && val.length && val.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
          const edges = val.filter(isEdge);
          if (edges.length === val.length) {
            val.forEach((e0, i) => {
              const e = e0 as Dict;
              const src = e["from"] ?? e["source"];
              const dst = e["to"] ?? e["target"];
              for (const [side, ref] of [["from", src], ["to", dst]] as const) {
                if (ref && !ids.has(String(ref)) && !String(ref).startsWith("boundary:")) {
                  flag("high", "UNKNOWN_REF", `${key}[${i}].${side} -> '${ref}' matches no declared id`, `${path ? path + "." : ""}${key}[${i}]`);
                }
              }
            });
          }
          walkEdges(val, path ? `${path}.${key}` : key);
        } else if (val && typeof val === "object" && !Array.isArray(val)) {
          walkEdges(val, path ? `${path}.${key}` : key);
        }
      }
    } else if (Array.isArray(obj)) {
      obj.forEach((v, i) => walkEdges(v, `${path}[${i}]`));
    }
  };
  walkEdges(doc, "");
  for (const [key, val] of Object.entries(doc)) {
    if (Array.isArray(val)) {
      val.forEach((it, i) => walkEdges(it, `${key}[${i}]`));
    } else if (val && typeof val === "object") {
      walkEdges(val, key);
    }
  }

  const counts = Object.fromEntries(Object.entries(doc).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).length]));
  if (kind === "registry") {
    if (!(doc["stages"] as unknown[])?.length) flag("info", "NO_STAGES", "no stage list — chain coverage summary will be empty", "stages");
    ((doc["stages"] as Dict[]) ?? []).forEach((s, i) => {
      const ctrls = (s["controls"] as Dict) ?? {};
      const ctrlIds = new Set(Array.isArray(ctrls) ? [] : ((ctrls["preventive"] as string[]) ?? []));
      const declaredList = Array.isArray(s["controlIds"]) ? (s["controlIds"] as string[]) : [];
      const declared = new Set(declaredList);
      for (const cid of [...ctrlIds, ...declared].sort()) {
        if (!ids.has(cid)) flag("medium", "STAGE_REF", `stage ${s["id"] ?? i} references unknown control ${cid}`, `stages[${i}]`);
      }
      if (!ctrlIds.size && !declared.size) flag("low", "ORPHAN_STAGE", `stage ${s["id"] ?? i} has no controls`, `stages[${i}]`);
    });
    for (const c of (doc["controls"] as Dict[]) ?? []) {
      if (!(c["stageIds"] as string[])?.length) flag("low", "ORPHAN", `control ${c["id"]} maps to no stage`, "controls");
    }
    for (const d of (doc["detections"] as Dict[]) ?? []) {
      if (!(d["logSources"] as string[])?.length) flag("medium", "NO_SOURCE", `detection ${d["id"]} has no telemetry source`, "detections");
    }
  }
  if (kind === "inventory") {
    ((doc["nodes"] as Dict[]) ?? []).forEach((n, i) => {
      if (!n["name"]) flag("low", "NO_NAME", `nodes[${i}] has no name`, "nodes");
      if (n["criticality"] && !["low", "medium", "high", "critical"].includes(String(n["criticality"]).toLowerCase())) {
        flag("medium", "BAD_ENUM", `nodes[${i}].criticality '${n["criticality"]}' not in enum`, "nodes");
      }
    });
  }

  const bySev: Record<string, number> = {};
  for (const f of findings) bySev[f.severity] = (bySev[f.severity] ?? 0) + 1;
  return {
    label, kind, findings,
    counts, graph_stats: { ids: ids.size, edges: Array.isArray(doc["edges"]) ? (doc["edges"] as unknown[]).length : 0 },
    by_severity: bySev,
    passed: !findings.some((f) => f.severity === "critical" || f.severity === "high"),
  };
}

// ---------------------------------------------------------------- generators
const rows = (doc: Dict, key: string): Dict[] => ((doc[key] as Dict[]) ?? []).filter((r) => r && typeof r === "object");

export function esc(text: unknown): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function genPortal(doc: Dict): string {
  const stages = rows(doc, "stages");
  const controls = rows(doc, "controls");
  const labs = rows(doc, "labs");
  const threats = [...rows(doc, "aiThreats"), ...rows(doc, "threats")];
  const byStage: Record<string, Dict[]> = {};
  for (const c of controls) {
    for (const s of (c["stageIds"] as string[]) ?? []) (byStage[s] ??= []).push(c);
  }
  const nav = stages.map((s, i) =>
    `<a href="#${slug(s["id"] ?? i)}"><b>${String(i + 1).padStart(2, "0")}</b><span>${esc(s["title"] ?? s["id"])}</span></a>`).join("");
  let sec = "";
  stages.forEach((s, i) => {
    const cs = byStage[String(s["id"])] ?? [];
    sec += `<section class="stage" id="${slug(s["id"] ?? i)}"><div class="rail">${i + 1}</div><div>` +
      `<p class="eyebrow">${esc(s["id"])} · ${esc(s["failureType"] ?? "stage")}</p>` +
      `<h2>${esc(s["title"] ?? s["id"])}</h2>` +
      `<p class="lede">${esc(s["summary"] ?? s["description"] ?? "")}</p>` +
      `<div class="chips">` + cs.map((c) => `<span class="chip"><b>${esc(c["id"])}</b> ${esc(c["name"] ?? "")}</span>`).join("") +
      `</div></div></section>`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc["title"] ?? "Registry portal")}</title><style>
:root{--ink:#12161c;--paper:#f5f2ea;--rule:rgba(18,22,28,.16);--accent:#0f6d5f}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 Georgia,serif}
.wrap{display:grid;grid-template-columns:280px 1fr;gap:36px;max-width:1180px;margin:0 auto;padding:40px 22px}
nav{position:sticky;top:24px;align-self:start;border-left:2px solid var(--accent);padding-left:14px}
nav a{display:flex;gap:10px;text-decoration:none;color:var(--ink);padding:5px 0;font-size:13px}
nav a b{color:var(--accent);font-family:ui-monospace,monospace}
header{grid-column:1/-1;border-bottom:1px solid var(--rule);padding-bottom:18px}
h1{font-size:38px;margin:0 0 6px;letter-spacing:-.02em}
.stage{display:grid;grid-template-columns:64px 1fr;gap:18px;padding:24px 0;border-bottom:1px solid var(--rule)}
.rail{font:700 40px/1 ui-monospace,monospace;color:var(--accent)}
.eyebrow{margin:0;font:11px/1 ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:#6a7382}
h2{margin:6px 0 4px;font-size:22px} .lede{margin:0 0 10px;color:#39414f;max-width:70ch}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{border:1px solid var(--rule);padding:4px 8px;font-size:12px;background:#fff;border-radius:2px}
.chip b{font-family:ui-monospace,monospace;color:var(--accent)}
.meta{display:flex;gap:22px;font:12px/1 ui-monospace,monospace;color:#6a7382;margin-top:10px}
</style></head><body><div class="wrap">
<header><h1>${esc(doc["title"] ?? "Registry portal")}</h1>
<p>Generated from one registry: ${stages.length} stages, ${controls.length} controls, ${labs.length} labs, ${threats.length} threats.</p>
<div class="meta"><span>REGISTRY · ${esc(doc["id"] ?? "inline")}</span><span>CC BY-SA 4.0</span></div></header>
<nav>${nav}</nav><main>${sec || "<p>No stages found.</p>"}</main></div></body></html>`;
}

export function genSlides(doc: Dict): string {
  const lines: string[] = [`# ${doc["title"] ?? "Deck"}`, "", "Source: one canonical registry.", ""];
  rows(doc, "stages").forEach((s, i) => {
    const ctrls = rows(doc, "controls").filter((c) => ((c["stageIds"] as string[]) ?? []).includes(String(s["id"]))).map((c) => String(c["id"] ?? "")).join(", ");
    const objs = [...rows(doc, "objectives"), ...rows(doc, "labs")]
      .filter((o) => ((o["stageIds"] as string[]) ?? []).includes(String(s["id"])))
      .map((o) => (o["text"] ?? o["title"] ?? o["id"])).slice(0, 3);
    const points = [`- Failure type: ${s["failureType"] ?? "—"}`];
    if (s["summary"]) points.push(`- ${s["summary"]}`);
    if (objs.length) points.push("- Learner does: " + objs.map(String).join("; "));
    if (ctrls) points.push(`- Controls: ${ctrls}`);
    lines.push(`## ${String(i + 1).padStart(2, "0")} · ${s["title"] ?? s["id"]}`, "", ...points, "");
  });
  return lines.join("\n");
}

export function genQuiz(doc: Dict): Dict[] {
  const stages = rows(doc, "stages");
  const controls = rows(doc, "controls");
  const stageNames = stages.map((s) => (s["title"] ?? s["id"]) as string);
  const items: Dict[] = [];
  stages.forEach((s, i) => {
    const pool = stageNames.filter((t) => t !== (s["title"] ?? s["id"]));
    if (!s["summary"] || pool.length < 3) return;
    items.push({
      id: `Q${String(i + 1).padStart(2, "0")}`, kind: "mcq", stageId: s["id"],
      prompt: `Which failure mode is described here? \u201c${String(s["summary"]).slice(0, 260)}\u201d`,
      options: [s["title"], ...pool.slice(0, 3)], answer: s["title"],
      explain: `${s["id"]} — failure category: ${s["failureCategory"] ?? "n/a"}.`,
    });
  });
  controls.forEach((c) => {
    const pool = controls.filter((x) => x["name"] !== c["name"] && x["id"] !== c["id"]).map((x) => x["name"] as string);
    if (!c["summary"] || pool.length < 3) return;
    const rng = [...String(c["id"])].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    let picks = [0, 1, 2].map((k) => pool[(rng + k * 7) % pool.length]);
    picks = [...new Set(picks)].slice(0, 3);
    items.push({
      id: `QC-${c["id"]}`, kind: "mcq", controlId: c["id"],
      prompt: `\u201c${String(c["summary"]).slice(0, 200)}\u201d describes which control?`,
      options: [c["name"], ...picks], answer: c["name"],
      explain: `${c["id"]} · ${((c["types"] as string[]) ?? [""])[0]} control · stages: ${((c["stageIds"] as string[]) ?? []).join(", ")} · verify: ${c["verification"] ?? ""}`.slice(0, 300),
    });
  });
  for (const c of controls) {
    items.push({
      id: `FC-${c["id"]}`, kind: "flashcard", controlId: c["id"],
      prompt: `How is ${c["name"]} actually implemented?`,
      answer: (c["implementation"] as string) || (c["summary"] as string) || "",
      tag: (c["category"] as string) ?? "",
    });
  }
  return items;
}

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rowsOut: unknown[][]): string {
  return rowsOut.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function genFlashcards(doc: Dict): string {
  const out: unknown[][] = [["front", "back", "tags"]];
  for (const t of [...rows(doc, "aiThreats"), ...rows(doc, "threats")]) {
    out.push([`${t["id"]}: ${t["title"] ?? t["name"]}`, (t["description"] as string) ?? (t["summary"] as string) ?? "", ((t["controlIds"] as string[]) ?? []).join(" ")]);
  }
  for (const c of rows(doc, "glossary")) {
    out.push([c["term"] ?? c["id"], (c["definition"] as string) ?? "", "glossary"]);
  }
  return toCsv(out);
}

export function genOpenapi(doc: Dict): string {
  const title = (doc["title"] as string) ?? "Registry API";
  const paths: string[] = [];
  for (const key of ["stages", "controls", "detections", "telemetryEvents", "labs", "aiThreats"]) {
    if (!rows(doc, key).length) continue;
    paths.push(`  /${key}:
    get:
      summary: List ${key} from the canonical registry
      operationId: list_${key}
      responses:
        '200':
          description: array of ${key} objects`);
    paths.push(`  /${key}/{itemId}:
    get:
      summary: Fetch one ${key.slice(0, -1)} by id
      operationId: get_${key}_one
      parameters:
        - in: path
          name: itemId
          required: true
          schema: {type: string}
      responses:
        '200':
          description: single ${key.slice(0, -1)}
        '404':
          description: not found`);
  }
  return `openapi: 3.1.0
info:
  title: ${title} read API
  version: "1.0"
  description: Read-only endpoints generated from the registry. No write surface by design.
servers:
  - url: /api
paths:
` + paths.join("\n") + "\n";
}

export function genTraceability(doc: Dict): string {
  const out: unknown[][] = [["stage", "control", "threat", "detection", "telemetry", "lab", "objective"]];
  const ctrls = rows(doc, "controls");
  const dets = rows(doc, "detections");
  const evs = rows(doc, "telemetryEvents");
  const labs = rows(doc, "labs");
  const objs = rows(doc, "objectives");
  const threatsAll = [...rows(doc, "aiThreats"), ...rows(doc, "threats")];
  for (const s of rows(doc, "stages")) {
    const sid = s["id"] as string;
    const stageControls = ctrls.filter((x) => ((x["stageIds"] as string[]) ?? []).includes(sid));
    for (const c of stageControls.length ? stageControls : [{}] as Dict[]) {
      const cid = c["id"] as string | undefined;
      const threats = threatsAll.filter((t) => cid && ((t["controlIds"] as string[]) ?? []).includes(cid)).map((t) => String(t["id"] ?? "")).join(",") || "-";
      const d = dets.filter((x) => cid && (((x["controlIds"] as string[]) ?? []).includes(cid) || ((x["stageIds"] as string[]) ?? []).includes(sid))).map((x) => String(x["id"] ?? ""));
      const e = evs.filter((x) => ((x["stageIds"] as string[]) ?? []).includes(sid)).map((x) => String(x["id"] ?? ""));
      const l = labs.filter((x) => ((x["stageIds"] as string[]) ?? []).includes(sid)).map((x) => String(x["id"] ?? ""));
      const o = objs.filter((x) => ((x["stageIds"] as string[]) ?? []).includes(sid)).map((x) => String(x["id"] ?? ""));
      out.push([sid ?? "", cid ?? "-", threats, d.join(",") || "-", e.join(",") || "-", l.join(",") || "-", o.join(",") || "-"]);
    }
  }
  return toCsv(out);
}

export function genMarkdown(doc: Dict): string {
  const lines: string[] = [`# ${doc["title"] ?? "Registry"} as prose`, ""];
  rows(doc, "stages").forEach((s, i) => {
    lines.push(`## ${String(i + 1).padStart(2, "0")} — ${s["title"] ?? s["id"]}`, "", (s["summary"] as string) ?? "", "");
    for (const c of rows(doc, "controls").filter((x) => ((x["stageIds"] as string[]) ?? []).includes(String(s["id"]))).slice(0, 12)) {
      lines.push(`- **${c["id"]} ${c["name"] ?? ""}** — ${c["summary"] ?? ""}`);
    }
    lines.push("");
  });
  return lines.join("\n");
}

export const ARTIFACTS: Record<string, { name: string; file: string; mime: string; gen: (d: Dict) => string }> = {
  portal: { name: "Learning portal (HTML)", file: "portal.html", mime: "text/html", gen: genPortal },
  slides: { name: "Deck outline (Marp/PPTX-ready Markdown)", file: "deck.md", mime: "text/markdown", gen: genSlides },
  quiz: { name: "Quiz bank (JSON)", file: "quiz.json", mime: "application/json", gen: (d) => JSON.stringify(genQuiz(d), null, 2) },
  flashcards: { name: "Flashcards (CSV)", file: "flashcards.csv", mime: "text/csv", gen: genFlashcards },
  openapi: { name: "Read API spec (OpenAPI 3.1)", file: "openapi.yaml", mime: "text/yaml", gen: genOpenapi },
  traceability: { name: "Traceability matrix (CSV)", file: "traceability.csv", mime: "text/csv", gen: genTraceability },
  prose: { name: "Book prose (Markdown)", file: "prose.md", mime: "text/markdown", gen: genMarkdown },
};

export function generateArtifacts(doc: Dict, kinds?: string[]): Array<{ key: string; name: string; file: string; size: number; preview: string; content: string }> {
  const out: Array<{ key: string; name: string; file: string; size: number; preview: string; content: string }> = [];
  for (const key of kinds ?? Object.keys(ARTIFACTS)) {
    const spec = ARTIFACTS[key];
    if (!spec) continue;
    const text = spec.gen(doc);
    out.push({
      key, name: spec.name,
      file: `${slug(doc["title"] ?? "registry")}-${spec.file}`,
      size: new TextEncoder().encode(text).length,
      preview: text.slice(0, 900),
      content: text,
    });
  }
  return out;
}

export function schemaFor(doc: Dict): Dict {
  const fields: Record<string, Array<{ name: string; type: string; observed: number }>> = {};
  const infer = (items: unknown[], key: string) => {
    const counts: Record<string, number> = {};
    for (const it of items ?? []) {
      if (it && typeof it === "object" && !Array.isArray(it)) {
        for (const [k] of Object.entries(it as Dict)) {
          counts[k] = (counts[k] ?? 0) + 1;
        }
      }
    }
    const total = (items ?? []).length;
    if (total) fields[key] = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([k, c]) => ({ name: k, type: "string", observed: c }));
  };
  for (const [key, val] of Object.entries(doc)) {
    if (Array.isArray(val) && val.length && val[0] && typeof val[0] === "object" && !Array.isArray(val[0])) infer(val, key);
  }
  return fields;
}
