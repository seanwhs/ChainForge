"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ShieldCheck, Zap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { PageHeader, Stat } from "@/components/page-header";
import { useChain, useChainMeasure } from "@/components/console-shell";
import { api } from "@/lib/client";

interface GNode { id: string; label: string; kind: string; description: string; stageId?: string; controlIds?: string[] }
interface GEdge { source: string; target: string; label: string }
interface Interrupt { controlId: string; controlName: string; attackEdge: string; note: string }
interface Control { id: string; name: string; category: string; types: string[]; stageIds: string[]; summary: string }
interface Payload {
  attackNodes: GNode[];
  attackEdges: GEdge[];
  defenseNodes: GNode[];
  defenseEdges: GEdge[];
  interrupts: Interrupt[];
  defense_by_stage: Record<string, string[]>;
  stages: Array<{ id: string; n: number; label: string }>;
  controls: Control[];
}

export default function DefenseGraphPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [showDefense, setShowDefense] = useState(true);
  const [showInterrupts, setShowInterrupts] = useState(true);
  const [detail, setDetail] = useState<{ kind: "attack" | "defense" | "interrupt"; node?: GNode; interrupt?: Interrupt } | null>(null);
  const { selected } = useChain();

  useEffect(() => {
    api<Payload>("/api/graph").then(setData).catch((e) => toast.error(e.message));
  }, []);

  // chain measure: defense depth per stage = how many interrupts defend its incoming edge
  const measure = useMemo(() => {
    if (!data) return null;
    const perStage: Record<string, number> = {};
    for (const i of data.interrupts) {
      const node = data.attackNodes.find((a) => a.id === i.attackEdge.split("->")[1]);
      if (node?.stageId) perStage[node.stageId] = (perStage[node.stageId] ?? 0) + 1;
    }
    const max = Math.max(1, ...Object.values(perStage));
    const rows: Record<string, { state: "proven" | "partial" | "gap"; pct: number; detail: string }> = {};
    for (const s of data.stages) {
      const n = perStage[s.id] ?? 0;
      const pct = Math.round((100 * n) / max);
      rows[s.id] = {
        state: n === 0 ? "gap" : pct >= 60 ? "proven" : "partial",
        pct,
        detail: `${n} documented interrupt${n === 1 ? "" : "s"} on the attack edge into this stage`,
      };
    }
    return rows;
  }, [data]);
  useChainMeasure(measure);

  if (!data) return <p className="eyebrow p-8">loading — laying out the attack and defense graph…</p>;

  const edgeFor = (fromId: string) => data.attackEdges.find((e) => e.source === fromId);
  const defenseFor = (stageId: string) =>
    (data.defense_by_stage[stageId] ?? []).map((id) => data.defenseNodes.find((d) => d.id === id)).filter(Boolean) as GNode[];
  const interruptsFor = (edge: GEdge | undefined) => {
    if (!edge || !showInterrupts) return [];
    return data.interrupts.filter((i) => i.attackEdge === `${edge.source}->${edge.target}`);
  };
  const dim = (stageId?: string) => selected && stageId && stageId !== selected;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="M7 · defense graph"
        title={<>One <span className="text-primary">attack path</span>, fifty-one places to break it</>}
        lede="The registry documents one canonical attack path across the twelve stages, a defensive layer for every stage, and the exact control that interrupts each attack edge. Read it as a design-review artefact."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="attack nodes" value={data.attackNodes.length} tone="info" />
        <Stat label="attack edges" value={data.attackEdges.length} tone="warn" />
        <Stat label="defense nodes" value={data.defenseNodes.length} tone="ok" />
        <Stat label="documented interrupts" value={data.interrupts.length} tone="ok" />
      </div>

      <div className="flex flex-wrap items-center gap-6 rounded-lg border bg-card/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <Switch id="sw-defense" checked={showDefense} onCheckedChange={setShowDefense} />
          <Label htmlFor="sw-defense" className="text-sm">Defense layer</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="sw-interrupts" checked={showInterrupts} onCheckedChange={setShowInterrupts} />
          <Label htmlFor="sw-interrupts" className="text-sm">Interrupts</Label>
        </div>
        <p className="ml-auto text-xs text-muted-foreground">Click anything for the full description. Click a stage in the chain strip to filter.</p>
      </div>

      <div className="relative">
        {data.attackNodes.map((node, idx) => {
          const edge = edgeFor(node.id);
          const stage = data.stages.find((s) => s.id === node.stageId);
          const defs = showDefense ? defenseFor(node.stageId ?? "") : [];
          const cuts = interruptsFor(edge);
          const faded = dim(node.stageId);
          return (
            <div key={node.id}>
              <div className={`grid gap-3 transition-opacity md:grid-cols-[3rem_1fr_1fr] ${faded ? "opacity-30" : ""}`}>
                <div className="hidden md:flex flex-col items-center pt-1">
                  <span className="mono text-xs text-muted-foreground">{stage ? String(stage.n).padStart(2, "0") : "—"}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDetail({ kind: "attack", node })}
                  className={`rounded-xl border p-3 text-left transition-colors hover:border-destructive/60 ${node.kind === "entry" ? "border-destructive/50 bg-destructive/5" : "border-destructive/30 bg-card"}`}
                >
                  <div className="flex items-center gap-2">
                    {node.kind === "entry" && <Zap className="size-3.5 text-destructive" />}
                    <span className="mono text-[10px] text-destructive">{node.id}</span>
                    <b className="text-sm">{node.label}</b>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{node.description}</p>
                </button>
                <div className="hidden md:flex flex-col gap-2">
                  {defs.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDetail({ kind: "defense", node: d })}
                      className="rounded-lg border border-primary/40 bg-primary/5 p-2.5 text-left transition-colors hover:border-primary"
                    >
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="size-3.5 text-primary" />
                        <span className="text-xs font-semibold">{d.label}</span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{d.description}</p>
                    </button>
                  ))}
                  {showDefense && defs.length === 0 && (
                    <p className="text-[11px] text-muted-foreground">no defense node documented for this stage</p>
                  )}
                </div>
              </div>
              {edge && (
                <div className={`ml-3 grid gap-3 py-1 transition-opacity md:ml-8 md:grid-cols-[3rem_1fr_1fr] ${dim(edge === data.attackEdges[data.attackEdges.length - 1] ? undefined : data.attackNodes[idx + 1]?.stageId) ? "opacity-30" : ""}`}>
                  <div className="hidden justify-center md:flex"><ArrowDown className="mt-1 size-4 text-destructive/60" /></div>
                  <div className="border-l-2 border-dashed border-destructive/40 pb-4 pl-4 md:border-l-0 md:pl-0">
                    <p className="text-[11px] italic text-muted-foreground md:hidden">↓ {edge.label}</p>
                    <p className="hidden text-[11px] italic text-muted-foreground md:block">{edge.label}</p>
                    {cuts.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {cuts.map((i, k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setDetail({ kind: "interrupt", interrupt: i })}
                            className="mono rounded border border-emerald-600/50 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-600 transition-colors hover:border-emerald-500 dark:text-emerald-400"
                            title={`${i.controlName} — ${i.note}`}
                          >
                            ✂ {i.controlId} · {i.note}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {detail && (
        <Card className="border-primary/50">
          <CardHeader className="pb-2">
            <CardDescription className="mono">
              {detail.kind === "interrupt" ? "interrupt" : detail.node?.id}
            </CardDescription>
            <CardTitle className="font-display text-lg">
              {detail.kind === "interrupt" ? detail.interrupt?.controlName : detail.node?.label}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {detail.kind === "interrupt" ? (
              <>
                <p>{detail.interrupt?.note}</p>
                <p className="text-muted-foreground">
                  Severs attack edge <span className="mono">{detail.interrupt?.attackEdge}</span>. Implemented by control <span className="mono text-primary">{detail.interrupt?.controlId}</span>.
                </p>
                {(() => {
                  const c = data.controls.find((x) => x.id === detail.interrupt?.controlId);
                  return c ? <p><b>Control summary:</b> {c.summary}</p> : null;
                })()}
              </>
            ) : (
              <>
                <p>{detail.node?.description}</p>
                {(detail.node?.controlIds?.length ?? 0) > 0 && (
                  <p className="text-muted-foreground">Linked controls: <span className="mono">{detail.node?.controlIds?.join(", ")}</span></p>
                )}
              </>
            )}
            <button type="button" className="text-xs underline" onClick={() => setDetail(null)}>close</button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="font-display">How to read this graph</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-muted-foreground">
          <p><b className="text-foreground">Left column</b> — the canonical attack path. The <span className="text-destructive">entry node</span> is an untrusted network position; every node after it exists because the previous stage succeeded.</p>
          <p><b className="text-foreground">Right column</b> — the defensive layer for that stage. Defense nodes are bundles of controls with a documented intent, not products.</p>
          <p><b className="text-foreground">Scissors badges</b> — interrupts: the specific control that stops this specific edge. Fifty-one edges have at least one. Turn the interrupt layer off to see how much of the path survives when nothing is enforced.</p>
          <p>Defense edges between adjacent stages mean earlier defenses reduce the likelihood of downstream success — that is the argument for fixing stage 1 before stage 12.</p>
        </CardContent>
      </Card>
    </div>
  );
}
