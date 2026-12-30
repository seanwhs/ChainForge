"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Activity, ShieldCheck, Server } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, Stat } from "@/components/page-header";
import { useChain, useChainMeasure } from "@/components/console-shell";
import { api } from "@/lib/client";

interface Ref { id: string; name?: string; category?: string; types?: string[]; type?: string; trustZone?: string; label?: string; n?: number }
interface Sim {
  id: string;
  name: string;
  failureDescription: string;
  components: Ref[];
  controls: Ref[];
  expectedExposure: string;
  stages: Ref[];
}
interface TrustBoundary { id: string; name: string; description: string; between: string[]; stageIds?: string[] }
interface Payload {
  scenarios: Sim[];
  presets: Record<string, unknown>[];
  assumptions: string[];
  trustBoundaries: TrustBoundary[];
  components: Ref[];
}

export default function ResiliencePage() {
  const [data, setData] = useState<Payload | null>(null);
  const [openSim, setOpenSim] = useState<string | null>(null);
  const { selected, setSelected } = useChain();

  useEffect(() => {
    api<Payload>("/api/resilience").then(setData).catch((e) => toast.error(e.message));
  }, []);

  // chain measure: documented failure simulations per stage
  const measure = useMemo(() => {
    if (!data) return null;
    const counts: Record<string, number> = {};
    for (const s of data.scenarios) for (const st of s.stages) counts[st.id as string] = (counts[st.id as string] ?? 0) + 1;
    const max = Math.max(1, ...Object.values(counts));
    const rows: Record<string, { state: "proven" | "partial" | "gap"; pct: number; detail: string }> = {};
    for (let i = 1; i <= 12; i++) {
      const sid = `STAGE-${String(i).padStart(2, "0")}`;
      const n = counts[sid] ?? 0;
      const pct = Math.round((100 * n) / max);
      rows[sid] = {
        state: n === 0 ? "gap" : pct >= 60 ? "proven" : "partial",
        pct,
        detail: n === 0 ? "no failure simulation documents this stage" : `${n} failure simulation${n === 1 ? "" : "s"} cover this stage`,
      };
    }
    return rows;
  }, [data]);
  useChainMeasure(measure);

  if (!data) return <p className="eyebrow p-8">loading — reading failure simulations…</p>;

  const sims = data.scenarios.filter((s) => !selected || s.stages.some((st) => st.id === selected));
  const withControls = data.scenarios.filter((s) => s.controls.length > 0).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="M10 · resilience simulations"
        title={<>What happens when a <span className="text-primary">control fails</span></>}
        lede="Each simulation names a failure, the components it touches, the controls that matter, and the exposure you should expect with and without them. Use them as design-review prompts, not as test results."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="failure simulations" value={data.scenarios.length} tone="info" />
        <Stat label="with mapped controls" value={withControls} tone="ok" />
        <Stat label="trust boundaries" value={data.trustBoundaries.length} tone="info" />
        <Stat label="components modelled" value={data.components.length} tone="warn" />
      </div>

      {selected && (
        <p className="rounded-md border border-primary bg-primary/10 px-3 py-2 text-sm">
          Filtered to <span className="mono">{selected}</span>. <button className="underline" onClick={() => setSelected(null)}>clear</button>
        </p>
      )}

      <Tabs defaultValue="sims">
        <TabsList>
          <TabsTrigger value="sims"><Activity className="mr-1 size-3.5" />Simulations</TabsTrigger>
          <TabsTrigger value="boundaries">Trust boundaries</TabsTrigger>
          <TabsTrigger value="assumptions">Assumptions</TabsTrigger>
        </TabsList>

        <TabsContent value="sims" className="mt-4 space-y-3">
          {sims.map((s) => {
            const open = openSim === s.id;
            return (
              <Card key={s.id} className={open ? "border-primary/50" : ""}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono text-xs text-primary">{s.id}</span>
                    <CardTitle className="font-display text-base">{s.name}</CardTitle>
                  </div>
                  <CardDescription>{s.failureDescription}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {s.stages.map((st) => <Badge key={st.id as string} variant="secondary" className="mono text-[10px]">{st.label}</Badge>)}
                  </div>
                  <button type="button" className="text-xs underline text-muted-foreground" onClick={() => setOpenSim(open ? null : s.id)}>
                    {open ? "collapse" : "show components, controls and expected exposure"}
                  </button>
                  {open && (
                    <div className="space-y-3">
                      <div>
                        <p className="eyebrow mb-1.5">components that fail</p>
                        <div className="flex flex-wrap gap-1.5">
                          {s.components.map((c) => (
                            <Badge key={c.id} variant="outline" className="font-normal">
                              <Server className="mr-1 size-3" />{c.name}{c.type ? ` (${String(c.type)})` : ""}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="eyebrow mb-1.5">controls that decide the outcome</p>
                        <div className="flex flex-wrap gap-1.5">
                          {s.controls.map((c) => (
                            <Badge key={c.id} variant="outline" className="font-normal">
                              <ShieldCheck className="mr-1 size-3 text-primary" />{c.name}
                            </Badge>
                          ))}
                          {s.controls.length === 0 && <span className="text-sm text-muted-foreground">none mapped — failure propagates</span>}
                        </div>
                      </div>
                      <div className="rounded-md border-l-2 border-primary bg-primary/5 px-3 py-2 text-sm">
                        <span className="eyebrow">expected exposure</span><br />{s.expectedExposure}
                      </div>
                      <Link href="/console/blast" className="inline-block text-xs underline text-primary">model this failure on the blast-radius map →</Link>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
          {sims.length === 0 && <p className="text-sm text-muted-foreground">No simulation for this stage.</p>}
        </TabsContent>

        <TabsContent value="boundaries" className="mt-4 space-y-3">
          {data.trustBoundaries.map((tb) => (
            <Card key={tb.id}>
              <CardHeader className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-xs text-primary">{tb.id}</span>
                  <CardTitle className="font-display text-base">{tb.name}</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-muted-foreground">{tb.description}</p>
                <p className="mono text-xs text-muted-foreground">between: {tb.between.join(" ↔ ")}</p>
                {(tb.stageIds?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {tb.stageIds!.map((sid) => <Badge key={sid} variant="secondary" className="mono text-[10px]">{sid}</Badge>)}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="assumptions" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
                {data.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                {data.assumptions.length === 0 && <li>No documented assumptions found in the registry.</li>}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
