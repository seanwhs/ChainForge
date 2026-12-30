"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Search, HelpCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PageHeader, Stat } from "@/components/page-header";
import { useChain, useChainMeasure } from "@/components/console-shell";
import { api } from "@/lib/client";

interface Scenario { id: string; name: string; description: string; anomaly: string; baseline: string }
interface Detection { id: string; title: string; hypothesis: string }
interface Investigation {
  id: string;
  number: number;
  name: string;
  description: string;
  stages: Array<{ id: string; label: string; n: number }>;
  scenarios: Scenario[];
  detections: Detection[];
  objectives: string[];
  questions: string[];
  solutionRef: string;
}
interface Payload { investigations: Investigation[]; stages: Array<{ id: string; n: number; label: string }> }

export default function InvestigationsPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [q, setQ] = useState("");
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const { selected, setSelected } = useChain();

  useEffect(() => {
    api<Payload>("/api/investigations").then(setData).catch((e) => toast.error(e.message));
  }, []);

  // chain measure: investigations per stage
  const measure = useMemo(() => {
    if (!data) return null;
    const counts: Record<string, number> = {};
    for (const inv of data.investigations) for (const s of inv.stages) counts[s.id] = (counts[s.id] ?? 0) + 1;
    const max = Math.max(1, ...Object.values(counts));
    const rows: Record<string, { state: "proven" | "partial" | "gap"; pct: number; detail: string }> = {};
    for (const s of data.stages) {
      const n = counts[s.id] ?? 0;
      const pct = Math.round((100 * n) / max);
      rows[s.id] = {
        state: n === 0 ? "gap" : pct >= 60 ? "proven" : "partial",
        pct,
        detail: n === 0 ? "no guided investigation covers this stage yet" : `${n} guided investigation${n === 1 ? "" : "s"} practise this stage`,
      };
    }
    return rows;
  }, [data]);
  useChainMeasure(measure);

  if (!data) return <p className="eyebrow p-8">loading — opening the case files…</p>;

  const needle = q.trim().toLowerCase();
  const items = data.investigations.filter((inv) => {
    if (selected && !inv.stages.some((s) => s.id === selected)) return false;
    if (needle && !`${inv.id} ${inv.name} ${inv.description} ${inv.objectives.join(" ")} ${inv.questions.join(" ")}`.toLowerCase().includes(needle)) return false;
    return true;
  });
  const totalQuestions = data.investigations.reduce((a, i) => a + i.questions.length, 0);
  const totalDetections = new Set(data.investigations.flatMap((i) => i.detections.map((d) => d.id))).size;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="M9 · SOC investigations"
        title={<>Practise the <span className="text-primary">questions</span> a real analyst asks</>}
        lede="Eight guided investigations over the synthetic telemetry scenarios. Work each one in the logs you generate, then reveal the guided questions to check your reasoning."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="investigations" value={data.investigations.length} tone="info" />
        <Stat label="guided questions" value={totalQuestions} tone="info" />
        <Stat label="detections exercised" value={totalDetections} tone="ok" />
        <Stat label="telemetry scenarios" value={new Set(data.investigations.flatMap((i) => i.scenarios.map((s) => s.id))).size} tone="warn" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search investigations…" className="pl-8" />
        </div>
        {selected && (
          <Badge variant="secondary" className="cursor-pointer" onClick={() => setSelected(null)}>
            {selected} · clear
          </Badge>
        )}
        <span className="ml-auto text-xs text-muted-foreground">{items.length} shown</span>
      </div>

      <div className="space-y-4">
        {items.map((inv) => {
          const open = revealed[inv.id];
          return (
            <Card key={inv.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">#{String(inv.number).padStart(2, "0")}</span>
                  <CardTitle className="font-display text-lg">{inv.name}</CardTitle>
                  <span className="mono text-xs text-muted-foreground">{inv.id}</span>
                </div>
                <CardDescription>{inv.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {inv.stages.map((s) => (
                    <Badge key={s.id} variant="secondary" className="mono text-[10px]">{String(s.n).padStart(2, "0")} · {s.label}</Badge>
                  ))}
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {inv.scenarios.map((s) => (
                    <div key={s.id} className="rounded-lg border bg-card/60 p-3 text-sm">
                      <div className="flex items-center gap-2"><span className="mono text-xs text-primary">{s.id}</span><b>{s.name}</b></div>
                      <p className="mt-1 text-muted-foreground">{s.description}</p>
                      <p className="mt-2 text-xs"><b>Normal baseline:</b> {s.baseline}</p>
                      <p className="mt-1 text-xs"><b>The anomaly:</b> {s.anomaly}</p>
                    </div>
                  ))}
                </div>

                <div>
                  <p className="eyebrow mb-1.5">learning objectives</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {inv.objectives.map((o) => <li key={o}>{o}</li>)}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {inv.detections.map((d) => (
                    <Badge key={d.id} variant="outline" className="font-normal" title={d.hypothesis}>{d.id} · {d.title}</Badge>
                  ))}
                  <button
                    type="button"
                    onClick={() => setRevealed((r) => ({ ...r, [inv.id]: !r[inv.id] }))}
                    className="ml-auto flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition-colors hover:border-primary"
                  >
                    <HelpCircle className="size-3.5" />
                    {open ? "Hide guided questions" : "Reveal guided questions"}
                  </button>
                </div>

                {open && (
                  <ol className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-4">
                    {inv.questions.map((qq, i) => (
                      <li key={i} className="text-sm"><b className="mono text-primary">Q{i + 1}.</b> {qq}</li>
                    ))}
                    <li className="pt-1 text-xs text-muted-foreground">Work the questions against generated logs on the <Link className="underline" href="/logs">log generator</Link>, then check the detections on the <Link className="underline" href="/console/rules">rule factory</Link>.</li>
                  </ol>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
