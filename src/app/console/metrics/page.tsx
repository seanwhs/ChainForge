"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { PageHeader, Stat } from "@/components/page-header";
import { useChain, useChainMeasure } from "@/components/console-shell";
import { api, type ChainStage } from "@/lib/client";

interface Overview {
  registry: { title: string; counts: Record<string, number> };
  chain: { stages: ChainStage[] };
  rules: { total: number; proven: number; unproven: number; crosscheck: string };
  posture: { assessments: number; latest: { id: string; client: string; score: number; band?: string } | null; controls: number };
  blast: { inventories: Array<{ id: string; name: string; nodes: number }> };
  ttx: { sessions: number; waves: number; injects: number };
  studio: { artefacts: string[] };
}

export default function OverviewPage() {
  const [o, setO] = useState<Overview | null>(null);
  const [verification, setVerification] = useState<{ results: Array<{ ruleId: string; status: string; hits_attack: number }>; summary: Record<string, number> } | null>(null);
  const [rules, setRules] = useState<Array<{ id: string; stageIds: string[] }>>([]);
  const { setSelected } = useChain();

  useEffect(() => {
    api<Overview>("/api/overview").then(setO).catch((e) => toast.error(e.message));
    api<typeof verification>("/api/rules/verify").then(setVerification).catch(() => {});
    api<{ rules: Array<{ id: string; stageIds: string[] }> }>("/api/rules").then((r) => setRules(r.rules)).catch(() => {});
  }, []);

  const resultsByRule = useMemo(() => {
    const map: Record<string, { status: string; hits_attack: number }> = {};
    for (const r of verification?.results ?? []) map[r.ruleId] = { status: r.status, hits_attack: r.hits_attack };
    return map;
  }, [verification]);

  // chain measure: per-stage detection proof coverage
  const measure = useMemo(() => {
    if (!o || !verification || !rules) return null;
    const rows: Record<string, { state: "proven" | "partial" | "gap"; pct: number; detail: string }> = {};
    for (const s of o.chain.stages) {
      const stageRules = rules.filter((r) => (r.stageIds as string[]).includes(s.id));
      const proven = stageRules.filter((r) => resultsByRule[r.id]?.status === "proven").length;
      const pct = stageRules.length ? (100 * proven) / stageRules.length : 0;
      rows[s.id] = {
        state: stageRules.length === 0 ? "gap" : pct >= 100 ? "proven" : pct >= 40 ? "partial" : "gap",
        pct,
        detail: stageRules.length
          ? `${proven}/${stageRules.length} detections proven (${stageRules.map((r) => r.id).join(", ")})`
          : `${s.controls} controls, no detections`,
      };
    }
    return rows;
  }, [o, verification, rules, resultsByRule]);
  useChainMeasure(measure);

  if (!o) {
    return <p className="eyebrow p-8">loading — reading the canonical registry…</p>;
  }

  const attention: Array<{ id: string; title: string; desc: string; href: string }> = [];
  if (o.rules.unproven > 0) attention.push({ id: "M1", title: `${o.rules.unproven} detection(s) never fire on attack telemetry`, desc: "Open the rule factory proof run and tighten or retire them.", href: "/console/rules" });
  if (o.posture.assessments === 0) attention.push({ id: "M2", title: "No control posture assessment yet", desc: "Run the questionnaire or load the demo client for a first-pass score.", href: "/console/posture" });
  if (o.blast.inventories.length <= 3) attention.push({ id: "M3", title: "Import your real architecture", desc: "The shipped inventories are samples — analyze your own C4/terraform/MCP graph.", href: "/console/blast" });
  if (o.ttx.sessions === 0) attention.push({ id: "M4", title: "No tabletop session run yet", desc: "Facilitate the 5-wave exercise from the registry and log decisions on the clock.", href: "/console/ttx" });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="one registry · five deliverables"
        title={<>Where this <span className="text-primary">engagement</span> stands</>}
        lede={`${o.registry.title} — one canonical model driving detection content, control posture, blast radius and exercises. Nothing is duplicated.`}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="controls" value={o.registry.counts.controls ?? 0} tone="info" />
        <Stat label="detections" value={o.registry.counts.detections ?? 0} tone="info" />
        <Stat label="threats" value={(o.registry.counts.aiThreats ?? 0) + (o.registry.counts.threats ?? 0)} tone="info" />
        <Stat label="rules proven" value={`${o.rules.proven}/${o.rules.total}`} tone={o.rules.proven === o.rules.total ? "ok" : "warn"} />
        <Stat label="cross-check" value={o.rules.crosscheck} tone="ok" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="font-display">The twelve stages as data</CardTitle>
            <CardDescription>Click a stage to filter it across modules.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Stage / failure category</TableHead>
                  <TableHead className="text-right">Controls</TableHead>
                  <TableHead className="text-right">Prev.</TableHead>
                  <TableHead className="text-right">Det.</TableHead>
                  <TableHead className="text-right">Tele.</TableHead>
                  <TableHead className="text-right">Risk</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {o.chain.stages.map((s) => (
                  <TableRow key={s.id} className="cursor-pointer" onClick={() => setSelected(s.id)}>
                    <TableCell className="mono text-muted-foreground">{String(s.n).padStart(2, "0")}</TableCell>
                    <TableCell>
                      <div className="font-medium">{s.label}</div>
                      <div className="text-xs text-muted-foreground">{s.failure_category}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{s.controls}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.preventive}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.detections}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.telemetry}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.risk}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="font-display">What needs attention</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {attention.length === 0 && <p className="text-sm text-muted-foreground">All clear — every module has state to explore.</p>}
              {attention.map((a) => (
                <Link key={a.id} href={a.href} className="flex items-start justify-between gap-2 rounded-lg border p-3 transition-colors hover:border-primary/50">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="mono text-xs text-primary">{a.id}</span>
                      <span className="text-sm font-medium">{a.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{a.desc}</p>
                  </div>
                  <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display">Provenance of every number</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p><span className="mono text-foreground">registry</span> — bundled from the canonical document; every module reads the same one.</p>
              <p><span className="mono text-foreground">telemetry</span> — 457 deterministic synthetic events (seed 20261229): 58 attack · 399 baseline · 9 curated alerts.</p>
              <p><span className="mono text-foreground">scoring</span> — documented weighting models, not calibrated risk. Read docs/MODULES.md before quoting numbers.</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { href: "/console/rules", id: "M1", title: "Detection factory", value: `${o.rules.proven}/${o.rules.total}`, sub: "rules proven" },
          { href: "/console/posture", id: "M2", title: "Control posture", value: o.posture.latest ? `${o.posture.latest.score}%` : "—", sub: o.posture.latest ? o.posture.latest.client : "no assessment yet" },
          { href: "/console/blast", id: "M3", title: "Blast radius", value: `${o.blast.inventories.length}`, sub: "inventories" },
          { href: "/console/ttx", id: "M4", title: "Tabletop", value: `${o.ttx.waves}w / ${o.ttx.injects}i`, sub: `${o.ttx.sessions} session(s)` },
          { href: "/console/studio", id: "M5", title: "Registry studio", value: `${o.studio.artefacts.length}`, sub: "artifact generators" },
        ].map((m) => (

          <Link key={m.id} href={m.href}>
            <Card className="h-full transition-colors hover:border-primary/50">
              <CardHeader className="pb-2">
                <CardDescription className="mono">{m.id} · {m.title}</CardDescription>
                <CardTitle className="mono text-2xl">{m.value}</CardTitle>
              </CardHeader>
              <CardContent><Badge variant="outline" className="text-[10px]">{m.sub}</Badge></CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { href: "/console/threats", label: "Threat atlas", note: "M6" },
          { href: "/console/graph", label: "Defense graph", note: "M7" },
          { href: "/console/labs", label: "Curriculum", note: "M8" },
          { href: "/console/investigations", label: "SOC cases", note: "M9" },
          { href: "/console/resilience", label: "Failure sims", note: "M10" },
          { href: "/console/sandbox", label: "Rule sandbox", note: "M11" },
        ].map((m) => (
          <Link key={m.href} href={m.href} className="rounded-lg border bg-card/60 px-3 py-2.5 text-sm transition-colors hover:border-primary">
            <span className="mono text-[10px] text-muted-foreground">{m.note}</span>
            <div className="font-medium">{m.label}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
