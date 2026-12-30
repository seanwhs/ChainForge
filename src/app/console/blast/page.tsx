"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader, Stat } from "@/components/page-header";
import { useChainMeasure } from "@/components/console-shell";
import { api, post, type ChainMeasureRow } from "@/lib/client";

interface Node { id: string; name: string; kind: string; zone: string; criticality: string; entry: boolean; stages: string[]; note?: string }
interface Edge { id: string; from: string; to: string; type: string; label: string; cut?: boolean }
interface Analysis {
  inventory: { id: string; name: string; nodes: number; edges: number; origin?: string };
  entries: string[];
  entries_available: Array<{ id: string; name: string; kind: string; criticality: string; entry: boolean }>;
  radius: number; baseline_radius: number; reachable: number;
  reachable_ids: string[];
  paths: Record<string, string[]>;
  exposure: number; worst_case_entry: number;
  graph_nodes: Node[];
  graph_edges: Edge[];
  top_reached: Array<{ id: string; name: string; criticality: string; kind: string; zone: string; weight: number }>;
  gains: Array<{ id: string; name: string; category: string; severs?: number; radius_after: number; gain_pct: number; edges_blocked?: string[] }>;
  controls: Array<{ id: string; name: string; category: string; severs: string[]; severs_edges: number; working: boolean }>;
  warnings: string[];
  model_notes: string[];
  matrix?: Array<{ entry: string; entry_name: string; reach: number; radius: number }>;
}

export default function BlastPage() {
  const [inventories, setInventories] = useState<Array<{ id: string; name: string; origin: string; nodes: number; edges: number; builtin: boolean }>>([]);
  const [invId, setInvId] = useState("case-study");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [entries, setEntries] = useState<string[]>([]);
  const [working, setWorking] = useState<string[]>([]);
  const [cut, setCut] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importForm, setImportForm] = useState({ name: "", raw: "" });

  const loadInventories = useCallback(() => {
    api<{ inventories: typeof inventories }>("/api/blast/inventories").then((r) => setInventories(r.inventories)).catch((e) => toast.error(e.message));
  }, []);

  const analyze = useCallback(async (inv: string, ents?: string[], work?: string[], cutIds?: string[]) => {
    try {
      const res = await post<{ analysis: Analysis }>("/api/blast/analyze", {
        inventory: inv, entries: ents, working: work, cut: cutIds, with_matrix: true,
      });
      setAnalysis(res.analysis);
    } catch (e) { toast.error((e as Error).message); }
  }, []);

  useEffect(() => { loadInventories(); }, [loadInventories]);
  useEffect(() => {
    setWorking([]); setCut([]);
    analyze(invId).then(() => {}).catch(() => {});
    api<{ inventory: { nodes: Node[] } }>(`/api/blast/inventory?id=${encodeURIComponent(invId)}`)
      .then((r) => setEntries(r.inventory.nodes.filter((n) => n.entry).map((n) => String(n.id))))
      .catch(() => {});
  }, [invId, analyze]);
  useEffect(() => {
    analyze(invId, entries, working, cut);
  }, [entries, working, cut, invId, analyze]);

  // chain measure: stages containing reachable assets light up
  const measure = useMemo(() => {
    if (!analysis) return null;
    const reached = new Set(analysis.reachable_ids);
    const rows: Record<string, ChainMeasureRow> = {};
    for (const n of analysis.graph_nodes) {
      for (const sid of n.stages ?? []) {
        if (reached.has(n.id)) {
          rows[sid] = { state: "reached", pct: 100, detail: `reachable: ${analysis.radius} weighted units` };
        }
      }
    }
    return rows;
  }, [analysis]);
  useChainMeasure(measure);

  const lanes = useMemo(() => {
    if (!analysis) return [] as Array<{ key: string; nodes: Node[]; weight: number }>;
    const byStage = new Map<string, Node[]>();
    for (const n of analysis.graph_nodes) {
      const keys = (n.stages ?? []).length ? n.stages : [n.zone ?? "unzoned"];
      for (const k of keys) {
        if (!byStage.has(k)) byStage.set(k, []);
        byStage.get(k)!.push(n);
      }
    }
    return [...byStage.entries()].map(([key, nodes]) => ({
      key,
      nodes,
      weight: nodes.filter((n) => analysis.reachable_ids.includes(n.id) && !analysis.entries.includes(n.id))
        .reduce((a, n) => a + ({ low: 1, medium: 2, high: 4, critical: 8 } as Record<string, number>)[n.criticality] || 2, 0),
    }));
  }, [analysis]);

  const importInventory = async () => {
    try {
      const res = await post<{ inventory: { id: string }; file: string }>("/api/blast/import", importForm);
      toast.success(`imported ${res.inventory.id}`);
      setImportOpen(false);
      setImportForm({ name: "", raw: "" });
      loadInventories();
      setInvId(res.inventory.id);
    } catch (e) { toast.error((e as Error).message); }
  };

  const toggle = (arr: string[], setArr: (v: string[]) => void, id: string) =>
    setArr(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  const nodeChip = (n: Node) => {
    const reached = analysis?.reachable_ids.includes(n.id);
    const isEntry = entries.includes(n.id);
    return (
      <Tooltip key={n.id}>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => toggle(entries, setEntries, n.id)}
            className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
              isEntry ? "border-sky-400 bg-sky-400/15" : reached ? "border-destructive/60 bg-destructive/10" : "border-border"
            } ${n.criticality === "critical" ? "font-semibold" : ""} ${n.criticality === "low" ? "text-muted-foreground" : ""}`}
          >
            {n.name}
          </button>
        </TooltipTrigger>
        <TooltipContent className="text-xs">
          {n.name} · {n.kind} · {n.zone} · {n.criticality}{n.note ? ` · ${n.note}` : ""}
        </TooltipContent>
      </Tooltip>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="M3 · blast radius"
        title="Reachability and isolation ROI"
        lede="An edge A → B means B trusts A, so owning A reaches B. Click node chips to toggle attack entry points; apply controls to cut trust edges."
        actions={
          <>
            {inventories.map((inv) => (
              <Button key={inv.id} size="sm" variant={inv.id === invId ? "default" : "outline"} className="max-w-40 truncate text-xs" onClick={() => setInvId(inv.id)} title={inv.name}>
                {inv.name}
              </Button>
            ))}
            <Sheet>
              <SheetTrigger asChild><Button variant="outline"><Upload className="mr-1.5 size-4" /> Import</Button></SheetTrigger>
              <SheetContent className="w-full sm:max-w-xl">
                <SheetHeader>
                  <SheetTitle>Import inventory</SheetTitle>
                  <SheetDescription>
                    Auto-detected: MCP manifests (mcpServers/agents), terraform show -json, C4 exports, or plain nodes/edges.
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-3">
                  <Input placeholder="Name" value={importForm.name} onChange={(e) => setImportForm({ ...importForm, name: e.target.value })} />
                  <Textarea placeholder="Paste JSON…" value={importForm.raw} onChange={(e) => setImportForm({ ...importForm, raw: e.target.value })} className="mono min-h-56 text-xs" />
                  <Button onClick={importInventory}>Parse, model, and analyse</Button>
                </div>
              </SheetContent>
            </Sheet>
          </>
        }
      />

      {analysis && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="exposure" value={`${analysis.exposure}%`} tone={analysis.exposure > 66 ? "bad" : analysis.exposure > 33 ? "warn" : "ok"} />
          <Stat label="weighted reach" value={analysis.radius} tone="info" />
          <Stat label="nodes reached" value={analysis.reachable} tone="info" />
          <Stat label="edges severed" value={analysis.graph_edges.filter((e) => e.cut).length} tone="ok" />
          <Stat label="entry points modelled" value={analysis.entries.length} tone="info" />
        </div>
      )}

      {analysis && (
        <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="font-display">Reachability</CardTitle>
              <CardDescription>Nodes grouped into lanes by registry stage. Click a chip to toggle it as an entry point.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {lanes.map((lane) => (
                <div key={lane.key} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                  <span className="mono w-40 shrink-0 truncate text-xs text-muted-foreground">{lane.key}</span>
                  <div className="flex flex-wrap gap-1.5">{lane.nodes.map(nodeChip)}</div>
                  <span className="mono ml-auto shrink-0 text-xs text-destructive">{lane.weight > 0 ? `+${lane.weight}` : "—"}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="font-display">How the chain breaks</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="eyebrow">exposure</span>
                    <span className="mono text-lg">{analysis.exposure}%</span>
                  </div>
                  <Progress value={analysis.exposure} className="mt-1 h-2.5" indicatorClassName="bg-destructive" />
                  <p className="mt-2 text-xs text-muted-foreground">
                    baseline (nothing working): {analysis.baseline_radius} units · current: {analysis.radius} · worst single entry: {analysis.worst_case_entry}
                  </p>
                </div>
                <div className="space-y-1">
                  {Object.entries(analysis.paths ?? {}).filter(([, p]) => p.length > 0).slice(0, 5).map(([target, path]) => (
                    <p key={target} className="mono truncate text-[11px] text-muted-foreground">
                      <span className="text-destructive">{target}</span> ← {[...path].reverse().join(" ← ")}
                    </p>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="font-display text-base">Isolation ROI — apply a control</CardTitle>
                {working.length > 0 && <Button size="sm" variant="ghost" onClick={() => setWorking([])}>clear applied</Button>}
              </CardHeader>
              <CardContent className="space-y-1.5">
                {analysis.controls.map((c) => {
                  const gain = analysis.gains.find((g) => g.id === c.id);
                  return (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded border px-2 py-1.5 text-xs hover:border-primary/50">
                      <Checkbox checked={working.includes(c.id)} onCheckedChange={() => toggle(working, setWorking, c.id)} />
                      <span className="flex-1">{c.name}</span>
                      <span className="mono text-muted-foreground">{c.category} · severs {c.severs_edges}</span>
                      {gain && <span className={`mono ${working.includes(c.id) ? "text-primary" : "text-amber-500"}`}>−{gain.gain_pct}%</span>}
                    </label>
                  );
                })}
                {analysis.controls.length === 0 && <p className="text-xs text-muted-foreground">This inventory models no controls.</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="font-display text-base">Top reachable assets</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow><TableHead>Node</TableHead><TableHead>Kind</TableHead><TableHead>Zone</TableHead><TableHead className="text-right">W</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {analysis.top_reached.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="text-xs">{t.name}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{t.kind}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{t.zone}</TableCell>
                        <TableCell className={`mono text-right text-xs ${t.weight >= 8 ? "text-destructive" : ""}`}>{t.weight}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {analysis && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="font-display text-base">Cut the chain by hand</CardTitle>
            <Badge variant="outline">{cut.length} edge(s) cut</Badge>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {analysis.graph_edges.map((e) => (
              <Tooltip key={e.id}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => toggle(cut, setCut, e.id)}
                    className={`mono rounded border px-1.5 py-0.5 text-[10px] transition-colors ${e.cut ? "border-destructive bg-destructive/10 text-destructive" : "border-border text-muted-foreground hover:border-destructive/50"}`}
                  >
                    {e.from}→{e.to}
                  </button>
                </TooltipTrigger>
                <TooltipContent className="text-xs">{e.type} · {e.label || e.id}</TooltipContent>
              </Tooltip>
            ))}
          </CardContent>
        </Card>
      )}

      {analysis && analysis.warnings.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="font-display text-base">Model notes</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-xs text-muted-foreground">
            {[...analysis.warnings, ...analysis.model_notes].map((w, i) => <p key={i}>• {w}</p>)}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
