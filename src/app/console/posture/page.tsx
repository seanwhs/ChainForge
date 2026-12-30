"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { FileText, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { PageHeader, Stat } from "@/components/page-header";
import { useChainMeasure, useChain } from "@/components/console-shell";
import { api, post, openReport, download, fmtPct, type ChainMeasureRow } from "@/lib/client";

interface Item {
  id: string; name: string; category: string; category_label: string; types: string[];
  summary: string; implementation: string; verification: string; stages: string[];
  stage_labels: string[]; threats: string[]; frameworks: string[]; weight: number; detections: string[];
  answer: string | null; evidence: string; owner: string; target: string;
}
interface Score {
  overall: number; completion: number; answered: number; total: number; unanswered: number;
  critical_gaps: number; band: string;
  categories: Array<{ key: string; label: string; score: number | null; answered: number; total: number; residual: number }>;
  gaps: Array<Record<string, unknown>>;
}
interface Assessment { id: string; client: string; created: string; updated: string; score: number; answered: number; total: number; critical_gaps: number }
interface Plan { phases: Record<string, Array<Record<string, unknown>>>; quick_wins: unknown[]; totals: Record<string, number> }

const STATES = [
  { id: "absent", label: "absent", tone: "text-destructive" },
  { id: "partial", label: "partial", tone: "text-amber-500" },
  { id: "implemented", label: "implemented", tone: "text-amber-500" },
  { id: "verified", label: "verified", tone: "text-primary" },
  { id: "na", label: "n/a", tone: "text-muted-foreground" },
];
const BANDS = ["exposed", "fragile", "managed", "resilient"];
const PHASE_LABEL: Record<string, string> = { "stop-the-chain": "1 · Stop the chain", "prove-it": "2 · Prove and detect", "harden": "3 · Harden", "govern": "4 · Govern" };

const ANSWER_TONE: Record<string, string> = { verified: "text-primary", implemented: "text-primary", partial: "text-amber-500", absent: "text-destructive", na: "text-muted-foreground" };

export default function PosturePage() {
  const [catalogue, setCatalogue] = useState<{ items: Item[]; categories: Array<{ label: string; count: number }> } | null>(null);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [score, setScore] = useState<Score | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [focusControl, setFocusControl] = useState<string | null>(null);
  const [scopeFilter, setScopeFilter] = useState<string>("all");
  const [page, setPage] = useState(0);
  const [report, setReport] = useState<{ title: string; files: Array<{ fmt: string; file: string }> } | null>(null);
  const [form, setForm] = useState({ client: "", assessor: "", audience: "board" });
  const { stages } = useChain();

  const loadAssessments = useCallback(async (prefer?: string) => {
    const list = await api<Assessment[]>("/api/posture/assessments");
    setAssessments(list);
    setActiveId(prefer ?? (list[0]?.id ?? null));
  }, []);

  const loadCatalogue = useCallback(async () => {
    const c = await api<{ items: Item[]; categories: Array<{ label: string; count: number }> }>("/api/posture/catalogue?scope=all");
    setCatalogue(c);
  }, []);

  useEffect(() => { loadCatalogue(); loadAssessments(); }, [loadCatalogue, loadAssessments]);

  const refreshScore = useCallback(async (id: string) => {
    const res = await api<{ assessment: Record<string, Item>; score: Score; plan: Plan }>(`/api/posture/assessment?id=${encodeURIComponent(id)}`);
    setScore(res.score);
    setPlan(res.plan);
  }, []);

  useEffect(() => {
    if (activeId) refreshScore(activeId).catch((e) => toast.error(e.message));
    else { setScore(null); setPlan(null); }
  }, [activeId, refreshScore]);

  const items = catalogue?.items ?? [];
  const [docItemsState, setDocItemsState] = useState<Record<string, Item>>({});
  useEffect(() => {
    if (!activeId) { setDocItemsState({}); return; }
    api<{ assessment: { items: Record<string, Item> } }>(`/api/posture/assessment?id=${encodeURIComponent(activeId)}`)
      .then((r) => setDocItemsState(r.assessment.items)).catch(() => {});
  }, [activeId]);

  // questionnaire view: weight-sorted (absent-first), paginated 12/page, filtered by scope + focus
  const filtered = useMemo(() => {
    let list = items.filter((it) => !focusControl || it.id === focusControl);
    if (scopeFilter !== "all") list = list.filter((it) => it.category === scopeFilter);
    return list;
  }, [items, scopeFilter, focusControl]);
  const pageItems = filtered.slice(page * 12, page * 12 + 12);

  // chain measure: stage credit
  const measure = useMemo(() => {
    if (!score || !docItemsState) return null;
    const rows: Record<string, ChainMeasureRow> = {};
    for (const st of stages) {
      const stageItems = items.filter((it) => it.stages.includes(st.id));
      let earned = 0, weight = 0;
      for (const it of stageItems) {
        const doc = docItemsState[it.id];
        if (!doc?.answer || doc.answer === "na") continue;
        const credit = { absent: 0, partial: 0.4, implemented: 0.8, verified: 1, na: 0 }[doc.answer] ?? 0;
        earned += credit * doc.weight;
        weight += doc.weight;
      }
      const pct = weight ? Math.round((100 * earned) / weight) : 0;
      rows[st.id] = { state: weight === 0 ? "void" : pct >= 75 ? "proven" : pct >= 45 ? "partial" : "gap", pct, detail: `${pct}% control credit · ${stageItems.length} controls` };
    }
    return rows;
  }, [score, stages, items, docItemsState]);
  useChainMeasure(measure);

  const answer = async (control: string, answerId: string) => {
    if (!activeId) return;
    try {
      await post("/api/posture/answer", { id: activeId, control, answer: answerId });
      await refreshScore(activeId);
      const r = await api<{ assessment: { items: Record<string, Item> } }>(`/api/posture/assessment?id=${encodeURIComponent(activeId)}`);
      setDocItemsState(r.assessment.items);
      await loadAssessments(activeId);
    } catch (e) { toast.error((e as Error).message); }
  };

  const bulkSet = async (answerId: string) => {
    if (!activeId) return;
    for (const it of pageItems) {
      await post("/api/posture/answer", { id: activeId, control: it.id, answer: answerId, evidence: "bulk-set from filtered view — attach real evidence before the report" });
    }
    toast.success(`${pageItems.length} controls set to ${answerId}`);
    await refreshScore(activeId);
    const r = await api<{ assessment: { items: Record<string, Item> } }>(`/api/posture/assessment?id=${encodeURIComponent(activeId)}`);
    setDocItemsState(r.assessment.items);
  };

  const createAssessment = async () => {
    try {
      const res = await post<{ assessment: { id: string; client: string } }>("/api/posture/assessments", form);
      toast.success(`assessment ${res.assessment.id} created`);
      await loadAssessments(res.assessment.id);
    } catch (e) { toast.error((e as Error).message); }
  };
  const demoAssessment = async () => {
    try {
      const res = await post<{ assessment: { id: string; client: string } }>("/api/posture/demo");
      toast.success(`demo client loaded: ${res.assessment.client}`);
      await loadAssessments(res.assessment.id);
    } catch (e) { toast.error((e as Error).message); }
  };
  const genReport = async () => {
    if (!activeId) return;
    try {
      const res = await post<{ title: string; files: Array<{ fmt: string; file: string }> }>("/api/posture/report", { id: activeId });
      setReport(res);
    } catch (e) { toast.error((e as Error).message); }
  };

  const bandIdx = score ? BANDS.indexOf(score.band) : -1;
  const evidenceRows = Object.values(docItemsState).filter((it) => it.answer && it.answer !== "na").slice(0, 24);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="M2 · control posture"
        title="Weighted control questionnaire"
        lede="Credit: absent 0 · partial 0.4 · implemented 0.8 · verified 1.0 — 'not applicable' leaves the denominator. Weights = threat exposure × stage risk."
        actions={
          <>
            <Sheet>
              <SheetTrigger asChild><Button><Plus className="mr-1.5 size-4" /> New assessment</Button></SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>New assessment</SheetTitle>
                  <SheetDescription>Creates a per-user record in Neon Postgres.</SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-3">
                  <Input placeholder="Client" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} />
                  <Input placeholder="Assessor" value={form.assessor} onChange={(e) => setForm({ ...form, assessor: e.target.value })} />
                  <Select value={form.audience} onValueChange={(v) => setForm({ ...form, audience: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="board">board</SelectItem>
                      <SelectItem value="internal">internal</SelectItem>
                      <SelectItem value="regulator">regulator</SelectItem>
                      <SelectItem value="client">client</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button onClick={createAssessment}>Create</Button>
                </div>
              </SheetContent>
            </Sheet>
            <Button variant="outline" onClick={demoAssessment}>Load demo client</Button>
            <Sheet>
              <SheetTrigger asChild><Button variant="outline" disabled={!activeId} onClick={genReport}><FileText className="mr-1.5 size-4" /> Board report</Button></SheetTrigger>
              <SheetContent className="w-full sm:max-w-xl">
                <SheetHeader>
                  <SheetTitle>{report?.title ?? "Board report"}</SheetTitle>
                  <SheetDescription>Generated server-side into the exports store; preview or download.</SheetDescription>
                </SheetHeader>
                {report && (
                  <div className="mt-4 space-y-2">
                    {report.files.map((f) => (
                      <div key={f.file} className="flex items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => openReport(f.file)}>open {f.fmt}</Button>
                        <Button size="sm" variant="ghost" onClick={() => download(f.file)}>download</Button>
                        <span className="mono text-xs text-muted-foreground">{f.file}</span>
                      </div>
                    ))}
                  </div>
                )}
              </SheetContent>
            </Sheet>
          </>
        }
      />

      {assessments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {assessments.slice(0, 6).map((a) => (
            <Button
              key={a.id} size="sm" variant={a.id === activeId ? "default" : "outline"}
              onClick={() => { setActiveId(a.id); setPage(0); setFocusControl(null); }}
            >
              {a.client} · {a.score}%
            </Button>
          ))}
        </div>
      )}

      {score && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="overall (weighted credit)" value={fmtPct(score.overall)} tone={score.overall >= 60 ? "ok" : score.overall >= 40 ? "warn" : "bad"} />
          <Stat label="completion" value={fmtPct(score.completion)} tone="info" />
          <Stat label="critical gaps" value={score.critical_gaps} tone={score.critical_gaps > 0 ? "bad" : "ok"} />
          <div className="rounded-lg border bg-card/60 px-3 py-2.5">
            <div className="flex gap-1">
              {BANDS.map((b, i) => (
                <div key={b} className={`flex-1 rounded-sm py-1 text-center mono text-[9px] uppercase ${i === bandIdx ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{b.slice(0, 3)}</div>
              ))}
            </div>
            <div className="eyebrow mt-1.5">band: {score.band}</div>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <CardTitle className="font-display">Questionnaire</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={scopeFilter} onValueChange={(v) => { setScopeFilter(v); setPage(0); }}>
                <SelectTrigger className="h-8 w-44 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">all domains</SelectItem>
                  {(catalogue?.categories ?? []).map((c) => <SelectItem key={c.label} value={c.label}>{c.label} ({c.count})</SelectItem>)}
                </SelectContent>
              </Select>
              {focusControl && <Badge variant="secondary" className="mono cursor-pointer" onClick={() => setFocusControl(null)}>focus: {focusControl} ✕</Badge>}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {pageItems.length === 0 && <p className="p-4 text-sm text-muted-foreground">No assessment yet — create one or load the demo client.</p>}
            <Accordion type="single" collapsible>
              {pageItems.map((it) => {
                const doc = docItemsState[it.id] ?? it;
                return (
                  <AccordionItem key={it.id} value={it.id}>
                    <AccordionTrigger className="px-4 py-3 hover:no-underline">
                      <div className="flex flex-1 flex-wrap items-center gap-2 pr-2 text-left">
                        <span className={`mono text-xs ${it.id === focusControl ? "text-destructive" : "text-sky-400"}`}>{it.id}</span>
                        <span className="text-sm font-medium">{it.name}</span>
                        <Badge variant="outline" className="text-[10px]">{it.category} · w{it.weight}</Badge>
                        <Badge variant="outline" className={`ml-auto text-[10px] ${doc.answer ? ANSWER_TONE[doc.answer] : ""}`}>
                          {doc.answer ?? "unassessed"}
                        </Badge>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <p className="text-sm text-muted-foreground">{it.summary}</p>
                      <p className="mt-1 text-xs text-muted-foreground"><span className="text-foreground">How:</span> {it.implementation}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {STATES.map((st) => (
                          <Button key={st.id} size="sm" variant={doc.answer === st.id ? "default" : "outline"} className={`h-7 text-xs ${doc.answer === st.id ? "" : st.tone}`} onClick={() => answer(it.id, st.id)}>
                            {st.label}
                          </Button>
                        ))}
                      </div>
                      <div className="mt-3 grid gap-2 sm:grid-cols-3">
                        <Input placeholder="evidence" defaultValue={doc.evidence ?? ""} onBlur={async (e) => { await post("/api/posture/answer", { id: activeId, control: it.id, evidence: e.target.value }); if (activeId) refreshScore(activeId); }} className="h-8 text-xs" />
                        <Input placeholder="owner" defaultValue={doc.owner ?? ""} onBlur={async (e) => { await post("/api/posture/answer", { id: activeId, control: it.id, owner: e.target.value }); }} className="h-8 text-xs" />
                        <Input placeholder="target" defaultValue={doc.target ?? ""} onBlur={async (e) => { await post("/api/posture/answer", { id: activeId, control: it.id, target: e.target.value }); }} className="h-8 text-xs" />
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground"><span className="text-foreground">verify by:</span> {it.verification}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {it.frameworks.map((f) => <Badge key={f} variant="secondary" className="text-[10px] font-normal">{f}</Badge>)}
                        {it.detections.map((d) => <Badge key={d} variant="outline" className="mono text-[10px]">{d}</Badge>)}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
            <Separator />
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="flex gap-1.5">
                {STATES.filter((st) => st.id !== "na").map((st) => (
                  <Button key={st.id} size="sm" variant="outline" className="h-7 text-xs" disabled={!activeId || pageItems.length === 0} onClick={() => bulkSet(st.id)}>bulk {st.label}</Button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                page {page + 1} / {Math.max(1, Math.ceil(filtered.length / 12))} · {filtered.length} items
                <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</Button>
                <Button size="sm" variant="ghost" disabled={(page + 1) * 12 >= filtered.length} onClick={() => setPage(page + 1)}>›</Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="font-display text-base">Domain scores</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Domain</TableHead><TableHead className="w-24">Score</TableHead><TableHead className="text-right">Ans.</TableHead><TableHead className="text-right">Residual</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {(score?.categories ?? []).map((c) => (
                    <TableRow key={c.key}>
                      <TableCell className="text-xs">{c.label}</TableCell>
                      <TableCell><Progress value={c.score ?? 0} className="h-1.5" /><span className="mono text-[10px] text-muted-foreground">{c.score !== null ? `${c.score}%` : "—"}</span></TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{c.answered}/{c.total}</TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{c.residual}</TableCell>
                    </TableRow>
                  ))}
                  {!score && <TableRow><TableCell colSpan={4} className="text-xs text-muted-foreground">no assessment loaded</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="font-display text-base">Remediation plan</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {plan && Object.entries(plan.phases).map(([key, rows]) => (
                <div key={key}>
                  <div className="eyebrow mb-1">{PHASE_LABEL[key]} · {rows.length}</div>
                  {rows.slice(0, 6).map((r) => (
                    <button key={String(r.id)} onClick={() => { setFocusControl(String(r.id)); setPage(0); }} className="flex w-full items-baseline justify-between gap-2 rounded border px-2 py-1 text-left text-xs hover:border-primary/60">
                      <span><span className="mono text-sky-400">{String(r.id)}</span> {String(r.name)}</span>
                      <span className="mono text-muted-foreground">{String(r.effort)} · {String(r.residual)}</span>
                    </button>
                  ))}
                </div>
              ))}
              {!plan && <p className="text-xs text-muted-foreground">The plan appears once answers exist.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="font-display text-base">Evidence register</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader><TableRow><TableHead>Control</TableHead><TableHead>State</TableHead><TableHead>Evidence</TableHead><TableHead>Owner</TableHead></TableRow></TableHeader>
                <TableBody>
                  {evidenceRows.map((it) => (
                    <TableRow key={it.id}>
                      <TableCell className="mono text-xs text-sky-400">{it.id}</TableCell>
                      <TableCell className={`text-xs ${ANSWER_TONE[it.answer ?? ""]}`}>{it.answer}</TableCell>
                      <TableCell className="max-w-40 truncate text-xs text-muted-foreground">{it.evidence || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{it.owner || "—"}</TableCell>
                    </TableRow>
                  ))}
                  {evidenceRows.length === 0 && <TableRow><TableCell colSpan={4} className="text-xs text-muted-foreground">Evidence is what makes the score auditable.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
