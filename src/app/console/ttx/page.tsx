"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Clock, FileText, Pause, Play, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PageHeader, Stat } from "@/components/page-header";
import { useChainMeasure, useChain } from "@/components/console-shell";
import { api, post, openReport, download, type ChainMeasureRow } from "@/lib/client";

interface Wave {
  id: string; number: number; title?: string; description: string; stages: string[];
  complications: string[]; guidance?: string; criteria: string[];
  injects: Array<{ id: string; title?: string; body: string; decision: string; discussion: string[]; evaluation?: string }>;
}
interface Session {
  id: string; client: string; facilitator: string; objective: string; duration: number;
  participants: string[]; running: boolean; started: string | null; clock: number;
  timeline: Array<{ injectId: string; waveId: string; at: number }>;
  waves: Wave[]; revealed: Record<string, { at_clock?: number; decided?: boolean }>;
  logs: Array<{ id: string; kind: string; text: string; owner: string; due: string; injectId: string; clock: number }>;
  wave_review: Record<string, { outcome_rating: string; criteria: Record<string, boolean>; notes: string }>;
  due?: string[]; current_wave?: string;
}
interface Scorecard {
  injects_total: number; injects_decided: number; coverage: number; readiness: number;
  decisions: number; decisions_with_owner: number; criteria_total: number; criteria_met: number;
  waves_reviewed: number; waves_total: number; controls_unexercised: string[];
}

const KIND_TONE: Record<string, string> = { decision: "text-primary", finding: "text-amber-500", followup: "text-sky-400", action: "text-sky-400", ioc: "text-destructive", note: "text-muted-foreground" };

export default function TtxPage() {
  const [plan, setPlan] = useState<{ waves: Wave[]; sessions: Array<{ id: string; client: string; decided: number; logs: number; clock: number; running: boolean }> } | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [clock, setClock] = useState(0);
  const [focusedInject, setFocusedInject] = useState<string | null>(null);
  const [logForm, setLogForm] = useState({ kind: "note", text: "", owner: "", due: "" });
  const [aar, setAar] = useState<{ title: string; files: Array<{ fmt: string; file: string }> } | null>(null);
  const [form, setForm] = useState({ client: "", facilitator: "", duration: "120", participants: "" });
  const { stages } = useChain();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadPlan = useCallback(async () => {
    const p = await api<{ waves: Wave[]; sessions: Session["timeline"] extends never ? never : Array<{ id: string; client: string; decided: number; logs: number; clock: number; running: boolean }> }>("/api/ttx/plan");
    setPlan(p);
  }, []);

  const loadSession = useCallback(async (id: string) => {
    const res = await api<{ session: Session; scorecard: Scorecard }>(`/api/ttx/session?id=${encodeURIComponent(id)}`);
    setSession(res.session);
    setScorecard(res.scorecard);
    setClock(res.session.clock);
  }, []);

  useEffect(() => { loadPlan(); }, [loadPlan]);

  // live clock: one tick every 10 s while running
  useEffect(() => {
    if (session?.running) {
      timer.current = setInterval(() => {
        post<{ session: Session; scorecard: Scorecard }>(`/api/ttx/session/${session.id}/tick`, { clock: session.clock + 10 })
          .then((res) => { setSession(res.session); setScorecard(res.scorecard); setClock(res.session.clock); })
          .catch(() => {});
      }, 10000);
      return () => { if (timer.current) clearInterval(timer.current); };
    }
  }, [session?.running, session?.id, session?.clock]);

  // chain measure: stages covered by revealed waves
  const measure = useMemo(() => {
    if (!session) return null;
    const rows: Record<string, ChainMeasureRow> = {};
    for (const w of session.waves) {
      const revealed = w.injects.some((i) => i.id in session.revealed);
      for (const sid of w.stages) {
        rows[sid] = { state: revealed ? "partial" : "void", pct: revealed ? 100 : 0, detail: revealed ? "wave revealed in session" : "wave not reached" };
      }
    }
    return rows;
  }, [session]);
  useChainMeasure(measure);

  const act = async (action: string, body: Record<string, unknown> = {}) => {
    if (!session) return;
    try {
      const res = await post<{ session: Session; scorecard: Scorecard }>(`/api/ttx/session/${session.id}/${action}`, body);
      setSession(res.session);
      setScorecard(res.scorecard);
      setClock(res.session.clock);
    } catch (e) { toast.error((e as Error).message); }
  };

  const seek = (minute: number) => act("tick", { clock: Math.max(0, Math.min(minute, session?.duration ?? 120)) });

  const createSession = async () => {
    try {
      const res = await post<{ session: Session }>("/api/ttx/session", {
        client: form.client || "Client",
        facilitator: form.facilitator,
        duration: Number(form.duration) || 120,
        participants: form.participants.split(",").map((p) => p.trim()).filter(Boolean),
      });
      toast.success(`session ${res.session.id} created`);
      await loadPlan();
      await loadSession(res.session.id);
    } catch (e) { toast.error((e as Error).message); }
  };

  const genAar = async () => {
    if (!session) return;
    try {
      const res = await post<{ title: string; files: Array<{ fmt: string; file: string }> }>(`/api/ttx/session/${session.id}/aar`);
      setAar(res);
    } catch (e) { toast.error((e as Error).message); }
  };

  const addLog = async () => {
    if (!session || !logForm.text.trim()) return;
    await act("log", { ...logForm, injectId: focusedInject ?? "" });
    setLogForm({ kind: "note", text: "", owner: "", due: "" });
    if (logForm.kind === "decision") toast.success("decision recorded — inject marked decided");
  };

  const dueOverdue = session?.due?.length ?? 0;

  if (!session) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="M4 · tabletop facilitator"
          title="AI-incident exercise design"
          lede="Five waves / twelve injects derived from the registry. Start a session, reveal injects on the clock, log decisions, and generate the after-action report."
          actions={
            <Sheet>
              <SheetTrigger asChild><Button><Plus className="mr-1.5 size-4" /> Start new session</Button></SheetTrigger>
              <SheetContent>
                <SheetHeader><SheetTitle>New session</SheetTitle><SheetDescription>Stored per-user in Neon Postgres.</SheetDescription></SheetHeader>
                <div className="mt-4 space-y-3">
                  <Input placeholder="Client" value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value })} />
                  <Input placeholder="Facilitator" value={form.facilitator} onChange={(e) => setForm({ ...form, facilitator: e.target.value })} />
                  <Input placeholder="Duration (minutes)" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} />
                  <Input placeholder="Participants (comma-separated)" value={form.participants} onChange={(e) => setForm({ ...form, participants: e.target.value })} />
                  <Button onClick={createSession}>Create</Button>
                </div>
              </SheetContent>
            </Sheet>
          }
        />
        <Card className="overflow-hidden">
          <CardHeader><CardTitle className="font-display">Exercise design from the registry</CardTitle></CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Wave</TableHead><TableHead>Focus</TableHead><TableHead>Stages</TableHead><TableHead className="text-right">Injects</TableHead><TableHead>Complications</TableHead><TableHead className="text-right">Criteria</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {(plan?.waves ?? []).map((w) => (
                  <TableRow key={w.id}>
                    <TableCell className="mono text-primary">W{w.number}</TableCell>
                    <TableCell>
                      <div className="font-medium">{w.title}</div>
                      <div className="text-xs text-muted-foreground line-clamp-2 max-w-xl">{w.description}</div>
                    </TableCell>
                    <TableCell className="mono text-xs">{w.stages.join(", ")}</TableCell>
                    <TableCell className="text-right tabular-nums">{w.injects.length}</TableCell>
                    <TableCell className="max-w-48 truncate text-xs text-muted-foreground">{w.complications.slice(0, 2).join("; ")}</TableCell>
                    <TableCell className="text-right tabular-nums">{w.criteria.length}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="font-display">Open a session</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {(plan?.sessions ?? []).length === 0 && <p className="text-sm text-muted-foreground">No sessions yet.</p>}
            {(plan?.sessions ?? []).map((s) => (
              <button key={s.id} onClick={() => loadSession(s.id)} className="flex w-full items-center justify-between rounded border px-3 py-2 text-sm hover:border-primary/60">
                <span><span className="font-medium">{s.client}</span> <span className="mono text-xs text-muted-foreground ml-2">{s.id}</span></span>
                <span className="text-xs text-muted-foreground">{s.decided} decisions · {s.logs} log entries · {s.clock}′ {s.running ? "· running" : ""} — resume</span>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`M4 · live facilitation — ${session.client}`}
        title={session.running ? "Running" : "Paused"}
        lede={session.objective}
        actions={
          <>
            <Sheet>
              <SheetTrigger asChild><Button variant="outline" onClick={genAar}><FileText className="mr-1.5 size-4" /> After-action report</Button></SheetTrigger>
              <SheetContent className="w-full sm:max-w-xl">
                <SheetHeader><SheetTitle>{aar?.title ?? "After-action report"}</SheetTitle></SheetHeader>
                {aar && (
                  <div className="mt-4 space-y-2">
                    {aar.files.map((f) => (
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
            <Button variant="ghost" onClick={() => { setSession(null); setScorecard(null); setAar(null); }}>close</Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="font-display flex items-center gap-2"><Clock className="size-4 text-primary" /> Clock</CardTitle>
              {dueOverdue > 0 && <Badge className="bg-destructive/15 text-destructive">{dueOverdue} inject(s) overdue — reveal</Badge>}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-4">
                <span className="mono text-4xl font-semibold tabular-nums">{clock}′<span className="text-lg text-muted-foreground"> / {session.duration}′</span></span>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => seek(clock - 5)}>−5′</Button>
                  <Button size="sm" variant={session.running ? "secondary" : "default"} onClick={() => act("action", { action: session.running ? "pause" : "start" })}>
                    {session.running ? <><Pause className="mr-1 size-3.5" /> Pause</> : <><Play className="mr-1 size-3.5" /> Run</>}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => seek(clock + 5)}>+5′</Button>
                </div>
              </div>
              <div className="relative h-8" onClick={(e) => {
                const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                seek(Math.round(((e.clientX - rect.left) / rect.width) * session.duration));
              }}>
                <div className="absolute top-4 h-1 w-full rounded bg-muted" />
                <div className="absolute top-4 h-1 rounded bg-primary" style={{ width: `${(clock / session.duration) * 100}%` }} />
                {session.timeline.map((t) => (
                  <div
                    key={t.injectId}
                    title={`${t.injectId} @ ${t.at}′`}
                    className={`absolute top-[9px] size-3 -translate-x-1/2 rounded-full border ${t.injectId in session.revealed ? "border-primary bg-primary" : "border-muted-foreground bg-background"}`}
                    style={{ left: `${(t.at / session.duration) * 100}%` }}
                  />
                ))}
                <div className="mono absolute top-0 flex w-full justify-between text-[9px] text-muted-foreground">
                  {session.waves.map((w) => <span key={w.id}>W{w.number}</span>)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input className="h-9 flex-1" placeholder={`log entry… ${focusedInject ? `(linked to ${focusedInject})` : ""}`} value={logForm.text} onChange={(e) => setLogForm({ ...logForm, text: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addLog()} />
                <Select value={logForm.kind} onValueChange={(v) => setLogForm({ ...logForm, kind: v })}>
                  <SelectTrigger className="h-9 w-28 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{["decision", "finding", "followup", "ioc", "note"].map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
                </Select>
                <Input className="h-9 w-24" placeholder="owner" value={logForm.owner} onChange={(e) => setLogForm({ ...logForm, owner: e.target.value })} />
                <Input className="h-9 w-24" placeholder="due" value={logForm.due} onChange={(e) => setLogForm({ ...logForm, due: e.target.value })} />
                <Button className="h-9" onClick={addLog}>Record</Button>
              </div>
            </CardContent>
          </Card>

          {session.waves.map((w) => (
            <Card key={w.id} className={session.current_wave === w.id ? "border-primary/50" : ""}>
              <CardHeader className="pb-2">
                <CardTitle className="font-display text-base">
                  Wave {w.number} · {w.title}
                  {session.current_wave === w.id && <Badge className="ml-2 bg-primary/15 text-primary">current</Badge>}
                </CardTitle>
                <CardDescription className="mono text-xs">{w.stages.join(", ")} — {w.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {w.injects.map((i) => {
                  const rv = session.revealed[i.id];
                  return (
                    <div key={i.id} className={`rounded-lg border p-3 ${rv ? "border-amber-500/40" : "border-dashed"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="mono text-xs text-sky-400">{i.id} · {i.title} ⟶ {session.timeline.find((t) => t.injectId === i.id)?.at}′</span>
                        <div className="flex gap-1.5">
                          {!rv && <Button size="sm" variant="outline" className="h-7" onClick={() => act("reveal", { injectId: i.id })}>Reveal</Button>}
                          <Button size="sm" variant="ghost" className="h-7" onClick={() => { setFocusedInject(i.id); toast(`log form armed for ${i.id}`); }}>log decision</Button>
                          <Button size="sm" variant="ghost" className="h-7" disabled={rv?.decided} onClick={() => act("log", { kind: "decision", text: i.decision, injectId: i.id })}>mark decided</Button>
                        </div>
                      </div>
                      {rv ? (
                        <>
                          <p className="mt-2 text-sm">{i.body}</p>
                          <p className="mt-1 text-xs text-amber-500">Decision needed: {i.decision}</p>
                          {rv.decided && <Badge variant="outline" className="mt-1 text-[10px] text-primary">decided</Badge>}
                        </>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">not revealed yet — reveal on the clock or when the room is ready</p>
                      )}
                    </div>
                  );
                })}
                <div className="rounded-lg bg-muted/40 p-3">
                  <div className="eyebrow mb-2">wave evaluation</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={session.wave_review[w.id]?.outcome_rating ?? ""} onValueChange={(v) => act("review", { waveId: w.id, outcome_rating: v, criteria: session.wave_review[w.id]?.criteria ?? {} })}>
                      <SelectTrigger className="h-8 w-32 text-xs"><SelectValue placeholder="outcome" /></SelectTrigger>
                      <SelectContent>{["strong", "adequate", "weak", "failed"].map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                    </Select>
                    {w.criteria.map((c, idx) => (
                      <label key={idx} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Checkbox
                          checked={Boolean(session.wave_review[w.id]?.criteria?.[String(idx)])}
                          onCheckedChange={(v) => act("review", { waveId: w.id, criteria: { ...(session.wave_review[w.id]?.criteria ?? {}), [String(idx)]: Boolean(v) } })}
                        />
                        {c}
                      </label>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="font-display text-base">Session scorecard</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 text-xs">
              {scorecard && (
                <>
                  <div className="rounded border p-2">injects decided <span className="mono block text-lg">{scorecard.injects_decided}/{scorecard.injects_total}</span></div>
                  <div className="rounded border p-2">coverage <span className="mono block text-lg">{scorecard.coverage}%</span></div>
                  <div className="rounded border p-2">decisions w/ owner <span className="mono block text-lg">{scorecard.decisions_with_owner}/{scorecard.decisions}</span></div>
                  <div className="rounded border p-2">criteria met <span className="mono block text-lg">{scorecard.criteria_met}/{scorecard.criteria_total}</span></div>
                  <div className="col-span-2 rounded border border-primary/40 p-2">
                    readiness <span className="mono ml-2 text-lg text-primary">{scorecard.readiness}%</span>
                    <p className="mt-1 text-[10px] text-muted-foreground">Readiness measures how well the exercise was run — it is not a security score. Pair it with M2.</p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="font-display text-base">Decision log</CardTitle></CardHeader>
            <CardContent className="max-h-72 space-y-1 overflow-auto">
              {session.logs.length === 0 && <p className="text-xs text-muted-foreground">Nothing logged yet.</p>}
              {session.logs.slice().reverse().map((l) => (
                <p key={l.id} className="flex items-baseline gap-2 text-xs">
                  <span className="mono text-muted-foreground">{l.clock}′</span>
                  <span className={`mono ${KIND_TONE[l.kind] ?? ""}`}>{l.kind}</span>
                  <span className="flex-1 truncate">{l.text}</span>
                  <span className="text-muted-foreground">{l.owner || l.due || ""}</span>
                </p>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="font-display text-base">Who is in the room</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <p className="text-xs text-muted-foreground">facilitator: {session.facilitator || "—"}</p>
              <p className="text-xs">{session.participants.join(", ") || "no participants recorded"}</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
