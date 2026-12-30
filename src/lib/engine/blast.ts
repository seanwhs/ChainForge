/**
 * Architecture blast-radius simulator over an imported inventory.
 * Faithful port of chainforge/blast.py.
 */
import { CRITICALITY_WEIGHT, slugname, pyround } from "./util";

export type Dict = Record<string, unknown>;

const KIND_WEIGHT_HINTS: Record<string, string> = {
  identity: "critical", database: "critical", warehouse: "critical", credential: "critical",
  messagebus: "high", queue: "high", cache: "high", gateway: "high", api: "high",
  agent: "high", mcp: "high", job: "medium", service: "medium", storage: "high",
  bucket: "medium", vm: "medium", container: "medium", cdn: "low", client: "low",
  user: "medium", external: "low",
};
const ENTRY_HINTS = ["user", "external", "client", "internet", "browser", "partner", "public"];
const TRUST_WORDS = /(authenticat|trust|depend|invoke|call|read from|write to|assume|session|query|consume)/i;
const PUBLIC_HINTS = /public_access|associate_public_ip|publicly|internet_facing|public-read|0\.0\.0\.0\/0|::\/0|"public"/i;

export function weight(node: Dict): number {
  return CRITICALITY_WEIGHT[String(node["criticality"] ?? "medium").toLowerCase()] ?? 2;
}

export function inferCrit(node: Dict): string {
  const text = ["kind", "type", "name", "technology", "zone"].map((k) => String(node[k] ?? "")).join(" ").toLowerCase();
  for (const [hint, crit] of Object.entries(KIND_WEIGHT_HINTS)) {
    if (text.includes(hint)) return crit;
  }
  if (node["is_relationship"] === false && text.includes("data")) return "high";
  return "medium";
}

function dedupe(edges: Dict[]): Dict[] {
  const seen = new Set<string>();
  const out: Dict[] = [];
  for (const e of edges) {
    const id = String(e["id"]);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out;
}

export function canonical(inventory: Dict): Dict {
  const nodes: Dict[] = [];
  for (const n0 of (inventory["nodes"] as Dict[]) ?? []) {
    const n = n0 ?? {};
    const nid = String(n["id"] ?? n["name"]);
    const crit = String(n["criticality"] ?? inferCrit(n)).toLowerCase();
    const kind = String(n["kind"] ?? n["type"] ?? "service");
    nodes.push({
      id: nid, name: (n["name"] as string) ?? nid, kind: kind.toLowerCase(),
      zone: (n["zone"] as string) || (n["boundary"] as string) || (n["trustZone"] as string) || "unzoned",
      criticality: crit in CRITICALITY_WEIGHT ? crit : "medium",
      entry: Boolean(n["entry"]) || ENTRY_HINTS.some((h) => kind.toLowerCase().includes(h)),
      stages: n["stages"] ?? [], note: (n["note"] as string) ?? "",
      data: n["data"] ?? [],
    });
  }
  const ids = new Set(nodes.map((n) => String(n["id"])));
  const edges: Dict[] = [];
  for (const e0 of (inventory["edges"] as Dict[]) ?? []) {
    const e = e0 ?? {};
    const a = String(e["from"] ?? e["source"] ?? "");
    const b = String(e["to"] ?? e["target"] ?? "");
    if (ids.has(a) && ids.has(b) && a !== b) {
      edges.push({
        id: (e["id"] as string) ?? `${a}->${b}`, from: a, to: b,
        type: String(e["type"] ?? "trust").toLowerCase(), label: (e["label"] as string) ?? "",
      });
    }
  }
  const controls: Dict[] = (((inventory["controls"] as Dict[]) ?? [])).map((c) => ({
    id: c["id"], name: (c["name"] as string) ?? c["id"],
    category: (c["category"] as string) ?? "",
    severs: (((c["severs"] as string[]) ?? [])).filter((x) => ids.has(x)),
    stages: c["stages"] ?? [],
  }));
  return {
    id: (inventory["id"] as string) ?? "inventory", name: (inventory["name"] as string) ?? "Inventory",
    origin: (inventory["origin"] as string) ?? "manual", nodes, edges: dedupe(edges),
    controls, model_notes: (inventory["model_notes"] as string[]) ?? [],
  };
}

function walkControls(payload: unknown, acc: Dict[]): void {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    for (const [k, v] of Object.entries(payload)) {
      if (k === "controls" && Array.isArray(v) && v.length && typeof v[0] === "object") acc.push(...(v as Dict[]));
      else walkControls(v, acc);
    }
  } else if (Array.isArray(payload)) {
    for (const v of payload) walkControls(v, acc);
  }
}

function addInternet(nodes: Dict[], edges: Dict[]): void {
  if (!nodes.some((n) => n["entry"])) return;
  nodes.unshift({
    id: "internet", name: "Internet", kind: "external", zone: "external",
    criticality: "low", entry: true, note: "synthetic origin for exposure analysis",
  });
  for (const n of nodes) {
    if (n["entry"] && n["id"] !== "internet") {
      edges.push({ id: `internet->${n["id"]}`, from: "internet", to: n["id"], type: "exposure", label: "reachable from outside" });
    }
  }
}

export function fromC4(payload: Dict, name = "C4 inventory"): Dict {
  const nodes: Dict[] = [];
  const edges: Dict[] = [];
  const scopes: Dict[] = [payload];
  for (const key of ["container", "systemLandscape", "softwareSystem", "deploymentNode"]) {
    if (payload[key] && typeof payload[key] === "object" && !Array.isArray(payload[key])) scopes.push(payload[key] as Dict);
  }
  const collect = (items: Dict[] | undefined, kind: string) => {
    for (const it of items ?? []) {
      if (!it || typeof it !== "object") continue;
      const nid = String(it["identifier"] ?? it["$id"] ?? it["id"] ?? it["name"]);
      const boundary = it["Boundary"] ?? it["boundary"] ?? {};
      nodes.push({
        id: nid, name: (it["name"] as string) ?? nid, kind,
        technology: (it["technology"] as string) ?? "",
        zone: (typeof boundary === "object" ? (boundary as Dict)["name"] : boundary) || (it["location"] as string) || "unzoned",
        criticality: inferCrit(it),
        entry: ["person", "user", "external"].includes(kind) || String(it["location"] ?? "").toLowerCase() === "external",
      });
      for (const rel of (it["relationships"] as Dict[]) ?? (it["relationshipsAsObject"] as Dict[]) ?? []) {
        const dst = rel["destinationId"] ?? rel["to"] ?? rel["destination"];
        const desc = (rel["description"] as string) ?? "";
        if (dst) edges.push({ id: `${nid}->${dst}`, from: nid, to: String(dst), type: TRUST_WORDS.test(desc) ? "trust" : "flow", label: desc });
      }
    }
  };
  const seenKinds = new Set<string>();
  for (const sc of scopes) {
    const lists: Array<[string, string]> = [
      ["people", "user"], ["person", "user"], ["actors", "user"],
      ["systems", "system"], ["softwareSystems", "system"],
      ["containers", "service"], ["components", "component"],
      ["databases", "database"], ["queues", "queue"],
    ];
    for (const [listKey, kind] of lists) {
      const items = sc[listKey];
      if (Array.isArray(items) && items.length && !seenKinds.has(kind)) {
        seenKinds.add(kind);
        collect(items as Dict[], kind);
      }
    }
    for (const rel of (sc["relationships"] as Dict[]) ?? []) {
      if (!rel || typeof rel !== "object") continue;
      const a = rel["from"] ?? rel["sourceId"] ?? (rel["source"] as Dict | undefined)?.["id"] ?? rel["from"];
      const b = rel["to"] ?? rel["destinationId"] ?? rel["target"];
      if (a && b) {
        edges.push({ id: `${a}->${b}`, from: String(a), to: String(b), type: TRUST_WORDS.test(String(rel["description"] ?? "")) ? "trust" : "flow", label: (rel["description"] as string) ?? "" });
      }
    }
  }
  const ctl: Dict[] = [];
  walkControls(payload, ctl);
  for (const n of nodes) {
    for (const c of ctl) {
      for (const nid of (c["severs"] as string[]) ?? []) {
        if (String(nid) === n["id"] && (n["criticality"] === "low" || n["criticality"] === "medium")) n["criticality"] = "high";
      }
    }
  }
  const known = new Set(nodes.map((n) => String(n["id"])));
  const filtered = edges.filter((e) => known.has(String(e["from"])) && known.has(String(e["to"])));
  // NB: the Python original passes a COPY of the edge list here, so the synthetic internet
  // node ends up with no exposure edges for C4 inventories — replicated intentionally.
  addInternet(nodes, [...filtered]);
  return { id: slugname(name), name, origin: "c4", nodes, edges: filtered, controls: ctl };
}

export function fromTerraform(payload0: Dict, name = "terraform state"): Dict {
  const payload = (payload0["values"] as Dict) ?? (payload0["planned_values"] as Dict) ?? payload0;
  const nodes: Dict[] = [];
  const edges: Dict[] = [];
  const walk = (mod: Dict) => {
    for (const r of (mod["resources"] as Dict[]) ?? []) {
      const rid = `${r["module"] ?? ""}.${r["type"] ?? ""}.${r["name"] ?? ""}`.replace(/^\.+|\.+$/g, "");
      const values = (r["values"] as Dict) ?? {};
      let pub = Boolean(values["public_access"] ||
        String(values["network_tier"] ?? "").toLowerCase() === "public" ||
        values["association_public_ip_address"] ||
        String(values["source"] ?? "").startsWith("0.0.0.0"));
      const blob = JSON.stringify(values ?? {});
      pub = pub || PUBLIC_HINTS.test(blob.replace(/false/g, "off").replace(/False/g, "off"));
      nodes.push({
        id: rid, name: `${(r["name"] as string) ?? rid}  [${r["type"] ?? ""}]`,
        kind: (r["type"] as string) ?? "resource",
        zone: String((r["provider_name"] as string) ?? "terraform").split("/").pop(),
        criticality: pub ? "high" : inferCrit(r),
        entry: pub, note: `arn/id: ${values["arn"] ?? values["id"] ?? ""}`.slice(0, 80),
      });
      const exprs = JSON.stringify(r["expressions"] ?? {});
      for (const m of exprs.matchAll(/"([a-z0-9_]+)\.([a-z0-9_-]+)\."/g)) {
        const dep = `${m[1]}.${m[2]}`;
        if (dep !== rid) edges.push({ id: `${dep}->${rid}`, from: dep, to: rid, type: "trust", label: "references" });
      }
      for (const d of (r["dependencies"] as string[]) ?? []) {
        edges.push({ id: `${d}->${rid}`, from: d, to: rid, type: "trust", label: "depends on" });
      }
    }
    for (const child of (mod["child_modules"] as Dict[]) ?? []) walk(child);
  };
  const root = (payload["root_module"] as Dict) ?? payload;
  walk(root);
  const known = new Set(nodes.map((n) => String(n["id"])));
  const filtered = edges.filter((e) => known.has(String(e["from"])) && known.has(String(e["to"])));
  return { id: slugname(name), name, origin: "terraform", nodes, edges: filtered, controls: (payload0["controls"] as Dict[]) ?? [] };
}

export function fromMcp(payload: Dict, name = "MCP manifest"): Dict {
  const nodes: Dict[] = (((payload["nodes"] as Dict[]) ?? [])).map((n) => ({ ...n }));
  const edges: Dict[] = [];
  for (const n of nodes) {
    for (const h of (n["hosts"] as string[]) ?? []) {
      edges.push({ id: `${h}->${n["id"]}`, from: h, to: String(n["id"]), type: "trust", label: "connects" });
    }
  }
  const servers = (payload["mcpServers"] as Record<string, Dict>) ?? (payload["servers"] as Record<string, Dict>) ?? (payload as Record<string, Dict>);
  if (servers && typeof servers === "object" && !Array.isArray(servers)) {
    for (const [sname, cfg0] of Object.entries(servers)) {
      if (!cfg0 || typeof cfg0 !== "object") continue;
      const cfg = cfg0;
      const nid = `mcp:${sname}`;
      const tools = (cfg["tools"] as Dict[]) ?? [];
      const scopes = [...new Set([...tools.flatMap((t) => (t["scopes"] as string[]) ?? []), ...((cfg["scopes"] as string[]) ?? [])])].sort();
      const risky = scopes.some((s) => ["*", "db.*", "admin"].includes(s)) || cfg["allowAllTools"] || !cfg["authType"];
      nodes.push({
        id: nid, name: `MCP · ${sname}`, kind: "mcp", zone: (cfg["zone"] as string) ?? "AI platform",
        criticality: risky ? "critical" : "high", entry: String(cfg["url"] ?? "").startsWith("http://"),
        stages: ["STAGE-08"],
        note: `authType=${cfg["authType"] ?? "none"}, tools=${tools.length}, scopes=${scopes.slice(0, 6).join(", ") || "unset"}`,
      });
      const targets = (cfg["bindsTo"] as string[]) ?? (cfg["targets"] as string[]) ?? tools.filter((t) => t["target"]).map((t) => String(t["target"]));
      for (const tg of targets) {
        edges.push({ id: `${nid}->${tg}`, from: nid, to: String(tg), type: "trust", label: "executes with brokered credential" });
      }
      if (cfg["agent"]) {
        edges.push({ id: `${cfg["agent"]}->${nid}`, from: String(cfg["agent"]), to: nid, type: "trust", label: "invokes tools" });
      }
    }
  }
  for (const [aname, acfg] of Object.entries((payload["agents"] as Record<string, Dict>) ?? {})) {
    nodes.push({
      id: aname, name: `Agent · ${aname}`, kind: "agent", zone: "AI platform",
      criticality: "high", entry: Boolean(acfg["userFacing"]), stages: ["STAGE-07"],
    });
    for (const s of (acfg["servers"] as string[]) ?? []) {
      edges.push({ id: `${aname}->mcp:${s}`, from: aname, to: `mcp:${s}`, type: "trust", label: "calls" });
    }
  }
  return { id: slugname(name), name, origin: "mcp", nodes, edges, controls: (payload["controls"] as Dict[]) ?? [] };
}

export function fromSimple(payload: Dict, name = "hand-built"): Dict {
  return {
    id: slugname(name), name, origin: "manual",
    nodes: (payload["nodes"] as Dict[]) ?? (payload["components"] as Dict[]) ?? [],
    edges: (payload["edges"] as Dict[]) ?? (payload["links"] as Dict[]) ?? [],
    controls: (payload["controls"] as Dict[]) ?? [],
  };
}

export function importAny(payload0: unknown, name = "inventory"): Dict {
  let payload = payload0;
  if (typeof payload === "string") payload = JSON.parse(payload) as Dict;
  const keys = new Set(Object.keys(payload as Dict));
  let inv: Dict;
  if (keys.has("mcpServers") || keys.has("agents")) inv = fromMcp(payload as Dict, name);
  else if (["root_module", "values", "planned_values", "terraform_version", "checks"].some((k) => keys.has(k))) inv = fromTerraform(payload as Dict, name);
  else if (["softwareSystem", "containers", "components", "people", "systemLandscape"].some((k) => keys.has(k))) inv = fromC4(payload as Dict, name);
  else if (keys.has("nodes") || keys.has("edges") || keys.has("components") || keys.has("links")) inv = fromSimple(payload as Dict, name);
  else inv = fromC4(payload as Dict, name);
  inv = canonical(inv);
  const ctl: Dict[] = [];
  walkControls(payload, ctl);
  if (ctl.length && !(inv["controls"] as Dict[]).length) inv["controls"] = ctl.filter((c) => c && typeof c === "object");
  const nodes = inv["nodes"] as Dict[];
  const exposed = nodes.filter((n) => n["entry"] || PUBLIC_HINTS.test(JSON.stringify(n)));
  if (exposed.length && nodes.every((n) => n["id"] !== "internet")) addInternet(nodes, inv["edges"] as Dict[]);
  if (!nodes.length) {
    throw new Error("no nodes found — expected nodes/edges, a C4 export, terraform show -json, or mcpServers");
  }
  return inv;
}

// ---------------------------------------------------------------- analysis
export class Graph {
  inv: Dict;
  nodes: Record<string, Dict> = {};
  byId: Record<string, Dict> = {};
  out: Record<string, Dict[]> = {};

  constructor(inv: Dict) {
    this.inv = inv;
    for (const n of inv["nodes"] as Dict[]) this.nodes[String(n["id"])] = n;
    for (const e of inv["edges"] as Dict[]) this.byId[String(e["id"])] = e;
    for (const e of inv["edges"] as Dict[]) (this.out[String(e["from"])] ??= []).push(e);
  }

  severed(controls: string[], extra?: string[], deployed?: string[]): Set<string> {
    const cut = new Set<string>();
    const ctlEdges = (severs: string[]) => {
      const targets = new Set(severs);
      for (const e of this.inv["edges"] as Dict[]) {
        if (targets.has(String(e["to"]))) cut.add(String(e["id"]));
      }
    };
    for (const cid of controls ?? []) {
      const c = (this.inv["controls"] as Dict[]).find((x) => x["id"] === cid);
      if (c) ctlEdges((c["severs"] as string[]) ?? []);
    }
    for (const cid of deployed ?? []) {
      const c = (this.inv["controls"] as Dict[]).find((x) => x["id"] === cid);
      if (c) ctlEdges((c["severs"] as string[]) ?? []);
    }
    for (const e of extra ?? []) cut.add(e);
    return cut;
  }

  reachable(entries: string[], cut: Set<string>): [string[], Record<string, string[]>] {
    const adj: Record<string, string[]> = {};
    for (const e of this.inv["edges"] as Dict[]) {
      if (!cut.has(String(e["id"]))) (adj[String(e["from"])] ??= []).push(String(e["to"]));
    }
    const seen: Record<string, string[]> = {};
    let frontier = entries.filter((n) => n in this.nodes);
    for (const n of frontier) seen[n] ??= [];
    while (frontier.length) {
      const nxt: string[] = [];
      for (const cur of frontier) {
        for (const dst of adj[cur] ?? []) {
          if (!(dst in seen)) {
            seen[dst] = [...(seen[cur] ?? []), cur];
            nxt.push(dst);
          }
        }
      }
      frontier = nxt;
    }
    return [Object.keys(seen), seen];
  }

  radius(entries: string[], cut: Set<string> = new Set()): Dict {
    const [reached, paths] = this.reachable(entries, cut);
    const targets = reached.filter((n) => !entries.includes(n));
    const total = targets.reduce((acc, n) => acc + weight(this.nodes[n]), 0);
    const byCrit: Record<string, number> = {};
    for (const n of targets) {
      const c = String(this.nodes[n]["criticality"]);
      byCrit[c] = (byCrit[c] ?? 0) + 1;
    }
    const top = targets
      .map((n) => ({
        id: n, name: this.nodes[n]["name"], criticality: this.nodes[n]["criticality"],
        kind: this.nodes[n]["kind"], zone: this.nodes[n]["zone"], weight: weight(this.nodes[n]),
      }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 12);
    return { reached, paths, radius: total, count: targets.length, by_criticality: byCrit, top };
  }
}

export function analyze(
  inv: Dict,
  entries?: string[],
  working?: string[],
  disabled?: string[],
  extraCut?: string[],
): Dict {
  const g = new Graph(inv);
  let entryIds = (entries ?? (inv["nodes"] as Dict[]).filter((n) => n["entry"]).map((n) => String(n["id"])) ?? [])
    .filter((e) => e in g.nodes);
  if (!entryIds.length && (inv["nodes"] as Dict[]).length) entryIds = [String((inv["nodes"] as Dict[])[0]["id"])];
  const workingSet = (working ?? []).filter((c) => !(disabled ?? []).includes(c));
  const baseline = g.radius(entryIds, new Set());
  const live = g.radius(entryIds, g.severed(workingSet, extraCut));
  const entryRadii = (inv["nodes"] as Dict[]).filter((n) => n["entry"])
    .map((n) => g.radius([String(n["id"])], new Set())["radius"] as number);
  const worstNoControls = entryRadii.length ? Math.max(...entryRadii) : (baseline["radius"] as number);
  const exposure = baseline["radius"] ? pyround((100 * (live["radius"] as number)) / (baseline["radius"] as number), 1) : 0.0;
  const gains = isolationGains(g, entryIds, workingSet, extraCut, live["radius"] as number);
  const baseCut = g.severed(workingSet, extraCut);
  return {
    inventory: {
      id: inv["id"], name: inv["name"], nodes: (inv["nodes"] as Dict[]).length,
      edges: (inv["edges"] as Dict[]).length, origin: inv["origin"],
    },
    entries: entryIds,
    entries_available: (inv["nodes"] as Dict[]).map((n) => ({
      id: n["id"], name: n["name"], kind: n["kind"], criticality: n["criticality"], entry: n["entry"],
    })),
    radius: live["radius"], baseline_radius: baseline["radius"], reachable: live["count"],
    reachable_ids: live["reached"], paths: live["paths"],
    exposure, by_criticality: live["by_criticality"],
    worst_case_entry: worstNoControls,
    graph_nodes: inv["nodes"],
    graph_edges: (inv["edges"] as Dict[]).map((e) => ({ ...e, cut: baseCut.has(String(e["id"])) })),
    top_reached: live["top"],
    gains,
    controls: ((inv["controls"] as Dict[]) ?? []).map((c) => ({
      id: c["id"], name: c["name"], category: c["category"] ?? "",
      severs: c["severs"] ?? [], stages: c["stages"] ?? [],
      severs_edges: g.severed([String(c["id"])]).size - g.severed([]).size,
      working: workingSet.includes(String(c["id"])),
    })),
    warnings: buildWarnings(g, entryIds, live),
    model_notes: (inv["model_notes"] as string[]) ?? [],
  };
}

function buildWarnings(g: Graph, entries: string[], live: Dict): string[] {
  const notes: string[] = [];
  const reached = new Set(live["reached"] as string[]);
  const isolated = (g.inv["nodes"] as Dict[]).filter(
    (n) => !reached.has(String(n["id"])) && !((g.inv["edges"] as Dict[]).some((e) => String(e["from"]) === String(n["id"]))),
  );
  if (isolated.length) {
    notes.push(`${isolated.length} node(s) have no outgoing trust edges — they cannot be reached by this model ` +
      "(add dependencies or mark them data assets).");
  }
  const sinks = ((g.inv["controls"] as Dict[]) ?? []).filter((c) => !(c["severs"] as string[]).length).map((c) => String(c["id"]));
  if (sinks.length) {
    notes.push(`${sinks.length} control(s) do not sever any trust edge in this inventory, so they cannot change ` +
      "the blast radius (e.g. logging, governance, detection).");
  }
  return notes;
}

function isolationGains(g: Graph, entries: string[], working: string[], extraCut: string[] | undefined, current: number): Dict[] {
  const baseCut = g.severed(working, extraCut);
  const rows: Dict[] = [];
  for (const c of (g.inv["controls"] as Dict[]) ?? []) {
    const cid = String(c["id"]);
    if (working.includes(cid)) continue;
    const cut = new Set([...baseCut, ...g.severed([cid])]);
    if (cut.size === baseCut.size) continue;
    const after = g.radius(entries, cut)["radius"] as number;
    const blocked = [...cut].filter((x) => !baseCut.has(x));
    rows.push({
      id: cid, name: c["name"], category: c["category"] ?? "",
      severs: blocked.length, edges_blocked: blocked.sort().slice(0, 8),
      radius_after: after,
      gain_pct: current ? pyround((100 * (current - after)) / current, 1) : 0.0,
    });
  }
  rows.sort((a, b) => (b.gain_pct as number) - (a.gain_pct as number));
  const k3 = bestCombo(g, entries, working, extraCut);
  const comboLabel = k3.combo.join(", ");
  const bestRow = k3.combo.length
    ? [{ id: "BEST-3", name: `Best 3-control combination: ${comboLabel}`, category: "combination",
         severs: k3.edges, radius_after: k3.radius, gain_pct: k3.gain_pct, edges_blocked: k3.edges_list }]
    : [];
  return [...rows.slice(0, 14), ...bestRow];
}

function bestCombo(g: Graph, entries: string[], working: string[], extraCut: string[] | undefined, k = 3): { combo: string[]; radius: number; edges: number; gain_pct: number; edges_list: string[] } {
  const current = g.radius(entries, g.severed(working, extraCut))["radius"] as number;
  const baseCut = g.severed(working, extraCut);
  const scored: Array<[number, string]> = [];
  for (const c of (g.inv["controls"] as Dict[]) ?? []) {
    const cid = String(c["id"]);
    if (working.includes(cid) || !((c["severs"] as string[]).length)) continue;
    const cut = new Set([...baseCut, ...g.severed([cid])]);
    if (cut.size !== baseCut.size) scored.push([g.radius(entries, cut)["radius"] as number, cid]);
  }
  scored.sort((a, b) => a[0] - b[0]);
  const pool = scored.slice(0, 14).map(([, cid]) => cid);
  const best: { combo: string[]; radius: number; edges: number; gain_pct: number; edges_list: string[] } = {
    combo: [], radius: current, edges: 0, gain_pct: 0.0, edges_list: [],
  };
  const combos = combinations(pool, Math.min(k, pool.length));
  for (const pick of combos) {
    const pickCut = g.severed([...pick], undefined);
    const cut = new Set([...baseCut, ...pickCut]);
    const r = g.radius(entries, cut)["radius"] as number;
    if (r < best.radius) {
      const blocked = [...cut].filter((x) => !baseCut.has(x));
      best.combo = [...pick];
      best.radius = r;
      best.edges = blocked.length;
      best.gain_pct = current ? pyround((100 * (current - r)) / current, 1) : 0.0,
      best.edges_list = blocked.sort().slice(0, 8);
    }
  }
  return best;
}

function combinations<T>(arr: T[], k: number): T[][] {
  const out: T[][] = [];
  const rec = (start: number, cur: T[]) => {
    if (cur.length === k) {
      out.push([...cur]);
      return;
    }
    for (let i = start; i < arr.length; i++) rec(i + 1, [...cur, arr[i]]);
  };
  if (k > 0 && arr.length >= k) rec(0, []);
  return out;
}

export function matrix(inv: Dict, entries?: string[]): Dict[] {
  const g = new Graph(inv);
  const entryIds = entries ?? (inv["nodes"] as Dict[]).filter((n) => n["entry"]).map((n) => String(n["id"])) ?? [];
  const rows = entryIds.map((e) => {
    const r = g.radius([e], new Set());
    return {
      entry: e, entry_name: (g.nodes[e] ?? {})["name"] ?? e,
      reach: (r["reached"] as string[]).length - 1, radius: r["radius"],
      criticals: (r["reached"] as string[]).filter((n) => g.nodes[n]["criticality"] === "critical"),
    };
  });
  rows.sort((a, b) => (b.radius as number) - (a.radius as number));
  return rows;
}
