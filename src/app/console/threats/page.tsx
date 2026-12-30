"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ShieldAlert, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader, Stat } from "@/components/page-header";
import { useChain, useChainMeasure } from "@/components/console-shell";
import { api } from "@/lib/client";

interface Threat {
  id: string;
  title: string;
  description: string;
  defensiveNotes: string;
  domain: string;
  isAi: boolean;
  stageIds: string[];
  controls: Array<{ id: string; name: string; category: string; types: string[] }>;
  frameworks: Array<{ framework: string; item: string; note: string }>;
}
interface Payload {
  threats: Threat[];
  frameworks: Record<string, number>;
  domains: string[];
  by_stage: Record<string, number>;
  stages: Array<{ id: string; n: number; label: string }>;
}

export default function ThreatAtlasPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<string | null>(null);
  const [domain, setDomain] = useState("all");
  const [framework, setFramework] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const { selected, setSelected } = useChain();

  useEffect(() => {
    api<Payload>("/api/threats").then(setData).catch((e) => toast.error(e.message));
  }, []);

  useEffect(() => {
    if (selected) setStage(selected);
  }, [selected]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return data.threats.filter((t) => {
      if (stage && !t.stageIds.includes(stage)) return false;
      if (domain !== "all" && t.domain !== domain) return false;
      if (framework !== "all" && !t.frameworks.some((f) => f.framework === framework)) return false;
      if (needle && !`${t.id} ${t.title} ${t.description} ${t.defensiveNotes}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [data, q, stage, domain, framework]);

  // chain measure: threat exposure per stage (more mapped threats = more exposed)
  const measure = useMemo(() => {
    if (!data) return null;
    const counts = data.by_stage;
    const max = Math.max(1, ...Object.values(counts));
    const rows: Record<string, { state: "proven" | "partial" | "gap"; pct: number; detail: string }> = {};
    for (const s of data.stages) {
      const n = counts[s.id] ?? 0;
      const pct = Math.round((100 * n) / max);
      rows[s.id] = {
        state: n === 0 ? "proven" : pct >= 60 ? "gap" : "partial",
        pct,
        detail: `${n} threat${n === 1 ? "" : "s"} mapped to this stage`,
      };
    }
    return rows;
  }, [data]);
  useChainMeasure(measure);

  if (!data) return <p className="eyebrow p-8">loading — reading the threat catalogue…</p>;

  const ai = data.threats.filter((t) => t.isAi).length;
  const withNotes = data.threats.filter((t) => t.defensiveNotes).length;
  const mappings = Object.values(data.frameworks).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="M6 · threat atlas"
        title={<>Every <span className="text-primary">threat</span> the registry knows about</>}
        lede="Each threat is linked to the stages it attacks, the controls that defend against it and the external frameworks it maps to. Filter to plan which controls close which threats."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="threats catalogued" value={data.threats.length} tone="info" />
        <Stat label="AI-specific" value={ai} tone="warn" />
        <Stat label="with defensive guidance" value={withNotes} tone="ok" />
        <Stat label="framework mappings" value={mappings} tone="info" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search threats…" className="pl-8" />
        </div>
        <Select value={domain} onValueChange={setDomain}>
          <SelectTrigger className="w-44"><SelectValue placeholder="Domain" /></SelectTrigger>
          <SelectContent>{["all", ...data.domains].map((d) => <SelectItem key={d} value={d}>{d === "all" ? "All domains" : d}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={framework} onValueChange={setFramework}>
          <SelectTrigger className="w-56"><SelectValue placeholder="Framework" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All frameworks</SelectItem>
            {Object.entries(data.frameworks).map(([f, n]) => <SelectItem key={f} value={f}>{f} ({n})</SelectItem>)}
          </SelectContent>
        </Select>
        {(stage || domain !== "all" || framework !== "all" || q) && (
          <button type="button" className="text-xs underline text-muted-foreground" onClick={() => { setQ(""); setDomain("all"); setFramework("all"); setSelected(null); setStage(null); }}>
            clear filters
          </button>
        )}
        <span className="ml-auto text-xs text-muted-foreground">{filtered.length} of {data.threats.length}</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {data.stages.map((s) => {
          const n = data.by_stage[s.id] ?? 0;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => { setStage(stage === s.id ? null : s.id); setSelected(stage === s.id ? null : s.id); }}
              className={`mono rounded-md border px-2 py-1 text-[11px] transition-colors ${stage === s.id ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/50"}`}
              title={s.label}
            >
              {String(s.n).padStart(2, "0")} · {n}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {filtered.map((t) => {
          const open = expanded === t.id;
          return (
            <Card key={t.id} className={open ? "lg:col-span-2" : ""}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-xs text-primary">{t.id}</span>
                  <CardTitle className="font-display text-base">{t.title}</CardTitle>
                  {t.isAi && <Badge className="mono text-[10px]">AI</Badge>}
                  <Badge variant="outline" className="mono text-[10px]">{t.domain}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">{t.description}</p>
                {t.defensiveNotes && (
                  <p className="rounded-md border-l-2 border-primary bg-primary/5 px-3 py-2 text-sm">
                    <span className="eyebrow">defense</span><br />{t.defensiveNotes}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {t.stageIds.map((sid) => {
                    const st = data.stages.find((x) => x.id === sid);
                    return <Badge key={sid} variant="secondary" className="mono text-[10px]">{st ? `${String(st.n).padStart(2, "0")} ${st.label}` : sid}</Badge>;
                  })}
                </div>
                {t.controls.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {t.controls.map((c) => (
                      <Badge key={c.id} variant="outline" className="text-[10px] font-normal">{c.id} · {c.name}</Badge>
                    ))}
                  </div>
                )}
                {t.frameworks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {t.frameworks.map((f, i) => (
                      <Badge key={i} variant="outline" className="mono text-[10px] text-sky-400">{f.framework}: {f.item}</Badge>
                    ))}
                  </div>
                )}
                <button type="button" className="text-xs underline text-muted-foreground" onClick={() => setExpanded(open ? null : t.id)}>
                  {open ? "collapse" : "open full card"}
                </button>
                {open && (
                  <div className="space-y-2 rounded-lg border bg-card/60 p-3 text-sm">
                    <p><b>What it attacks:</b> {t.description}</p>
                    {t.defensiveNotes && <p><b>How to defend:</b> {t.defensiveNotes}</p>}
                    <p><b>Stage positions:</b> {t.stageIds.map((sid) => { const st = data.stages.find((x) => x.id === sid); return st ? `#${st.n} ${st.label}` : sid; }).join(", ") || "—"}</p>
                    <p><b>Defending controls:</b> {t.controls.map((c) => `${c.id} (${c.category})`).join(", ") || "none mapped"}</p>
                    <div className="flex gap-2 pt-1">
                      <Link href="/console/posture" className="text-xs underline text-primary">assess these controls →</Link>
                      <Link href="/console/rules" className="text-xs underline text-primary">detection rules for this chain →</Link>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
        {filtered.length === 0 && (
          <Card className="lg:col-span-2">
            <CardContent className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
              <ShieldAlert className="size-8 opacity-40" />
              <p>No threat matches these filters.</p>
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader><CardTitle className="font-display">Reading the chain strip</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-xs text-muted-foreground">
          <p>While this page is open, the chain strip above shows <b>threat exposure</b>: how many catalogued threats map to each stage. Red means many known threats concentrate there; green means none are mapped.</p>
          <p><span className="mono text-foreground">proven</span> = no catalogued threat targets the stage · <span className="text-amber-500">partial</span> = some threats · <span className="text-destructive">gap</span> = a threat hotspot. High exposure is not a verdict — it tells you where defences earn the most credit.</p>
          <p>Threat catalogue is synthetic and pedagogical; framework mappings are descriptive pointers, not compliance attestations.</p>
        </CardContent>
      </Card>
    </div>
  );
}
