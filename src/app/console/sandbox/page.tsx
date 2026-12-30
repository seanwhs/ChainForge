"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Play, RotateCcw, Check, X, FlaskConical } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Stat } from "@/components/page-header";
import { useChainMeasure } from "@/components/console-shell";import { api, post } from "@/lib/client";

interface TelemDef { id: string; name: string; source: string; fields: Array<{ name: string; type: string; description: string }> }
interface RuleDef { id: string; title?: string; severity: string; sources: string[]; logic?: string; hypothesis?: string }
interface Clause { field: string; op: string; expected: unknown; actual: unknown; pass: boolean; note?: string }
interface AggNeed { fn: string; field: string; cmp: string; value: unknown; window_minutes: number | null; satisfiable_single: boolean; text: string }
interface BranchTrace { table: string; clauses: Clause[]; where_pass: boolean; group_by: string[]; aggs: AggNeed[]; fired: boolean }
interface RuleEval {
  ruleId: string; title?: string; severity: string; sources: string[];
  applies: boolean; fired: boolean; branches: BranchTrace[]; logic?: string; hypothesis?: string;
  stageIds: string[]; controlIds: string[];
}
interface EvalResult {
  rules: RuleEval[];
  fired: RuleEval[];
  summary: Record<string, number>;
  note: string;
  event: Record<string, unknown>;
}
interface Payload {
  telemetry: TelemDef[];
  rules: RuleDef[];
  samples: Record<string, Record<string, unknown>>;
  attack_samples: Record<string, Record<string, unknown>>;
  lists: Record<string, string[]>;
}

const opLabel: Record<string, string> = {
  "=": "equals", "!=": "not equals", ">": "greater than", ">=": "at least",
  "<": "less than", "<=": "at most", like: "matches", nlike: "does not match",
  in: "in list", notin: "not in list", isnull: "is null/empty", notnull: "is present",
  between: "between", notbetween: "outside",
};

export default function SandboxPage() {
  const [meta, setMeta] = useState<Payload | null>(null);
  const [telemId, setTelemId] = useState("TELEM-008");
  const [text, setText] = useState("");
  const [result, setResult] = useState<EvalResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Payload>("/api/sandbox").then(setMeta).catch((e) => toast.error(e.message));
  }, []);

  // load template when the telemetry type changes (or when meta arrives)
  useEffect(() => {
    if (!meta) return;
    const sample = meta.attack_samples[telemId] ?? meta.samples[telemId];
    if (sample) setText(JSON.stringify(sample, null, 2));
  }, [meta, telemId]);

  const evaluate = async () => {
    setBusy(true);
    try {
      const event = JSON.parse(text);
      const res = await post<EvalResult>("/api/rules/eval", { event });
      setResult(res);
      if (res.fired.length === 0) toast.warning("No rule fired on this event.");
    } catch (e) {
      toast.error((e as Error).message.includes("JSON") ? "That is not valid JSON — fix the syntax first." : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // chain measure: how many log types can be sandboxed per stage
  const measure = useMemo(() => {
    if (!meta) return null;
    const counts: Record<string, number> = {};
    for (const t of meta.telemetry) {
      for (const sid of (t as TelemDef & { stageIds?: string[] }).stageIds ?? []) counts[sid] = (counts[sid] ?? 0) + 1;
    }
    const max = Math.max(1, ...Object.values(counts));
    const rows: Record<string, { state: "proven" | "partial" | "gap"; pct: number; detail: string }> = {};
    for (let i = 1; i <= 12; i++) {
      const sid = `STAGE-${String(i).padStart(2, "0")}`;
      const n = counts[sid] ?? 0;
      rows[sid] = {
        state: n === 0 ? "gap" : n >= max ? "proven" : "partial",
        pct: Math.round((100 * n) / max),
        detail: n === 0 ? "no sandboxable log type is documented for this stage" : `${n} log type${n === 1 ? "" : "s"} available to experiment with`,
      };
    }
    return rows;
  }, [meta]);
  useChainMeasure(measure);

  if (!meta) return <p className="eyebrow p-8">loading — preparing the sandbox…</p>;

  const def = meta.telemetry.find((t) => t.id === telemId);
  const applicable = result ? result.rules.filter((r) => r.applies) : [];
  const fired = result?.fired ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="M11 · rule sandbox"
        title={<>Craft an event, <span className="text-primary">watch the rules judge it</span></>}
        lede="Pick a log type, edit the event, and every detection rule is evaluated against exactly this one record — clause by clause, so you can see which condition matched and which failed."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-display">The event under test</CardTitle>
            <CardDescription>
              {def ? `${def.id} — ${def.name} · source: ${def.source}` : "choose a log type"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select value={telemId} onValueChange={setTelemId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {meta.telemetry.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.id} · {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => {
                const s = meta.samples[telemId];
                if (s) setText(JSON.stringify(s, null, 2));
              }}><RotateCcw className="mr-1 size-3.5" />Load normal event</Button>
              <Button size="sm" variant="secondary" onClick={() => {
                const s = meta.attack_samples[telemId];
                if (s) { setText(JSON.stringify(s, null, 2)); toast("Loaded a real attack event from the synthetic telemetry."); }
                else toast.warning(`No attack sample exists for ${telemId} — the shipped scenarios do not include one.`);
              }}><FlaskConical className="mr-1 size-3.5" />Load attack event</Button>
              <Button size="sm" onClick={evaluate} disabled={busy}><Play className="mr-1 size-3.5" />{busy ? "Evaluating…" : "Evaluate"}</Button>
            </div>
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={14} className="mono text-xs" spellCheck={false} />
            <p className="text-xs text-muted-foreground">
              <span className="mono">correlation_id</span> starting with <span className="mono">corr-s…</span> marks an attack event in the shipped data; your own events do not need one.{" "}
              <Link href="/logs" className="underline text-primary">Generate realistic logs instead →</Link>
            </p>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {def && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="font-display text-base">Fields this log type carries</CardTitle></CardHeader>
              <CardContent>
                <div className="space-y-1.5">
                  {def.fields.map((f) => (
                    <div key={f.name} className="flex flex-wrap items-baseline gap-2 text-xs">
                      <span className="mono text-primary">{f.name}</span>
                      <Badge variant="outline" className="mono text-[10px]">{f.type}</Badge>
                      <span className="text-muted-foreground">{f.description}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {result && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="font-display text-base">Verdict</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="rules applicable" value={result.summary.applicable} tone="info" />
                  <Stat label="fired" value={result.summary.fired} tone={fired.length ? "ok" : "warn"} />
                  <Stat label="clauses passed" value={`${result.summary.clauses_passed}/${result.summary.clauses_evaluated}`} tone="info" />
                </div>
                <p className="text-xs text-muted-foreground">{result.note}</p>
                {fired.length > 0 && (
                  <div className="rounded-md border border-emerald-600/40 bg-emerald-500/10 p-3 text-sm">
                    <b className="text-emerald-600 dark:text-emerald-400">Fired: {fired.map((f) => f.ruleId).join(", ")}</b>
                    <ul className="mt-1 space-y-1 text-xs">
                      {fired.map((f) => <li key={f.ruleId}>{f.title} — {f.hypothesis}</li>)}
                    </ul>
                  </div>
                )}
                {applicable.filter((r) => !r.fired).map((r) => (
                  <details key={r.ruleId} className="rounded-lg border p-3">
                    <summary className="cursor-pointer text-sm">
                      <span className="mono text-primary">{r.ruleId}</span> · {r.title} — <span className="text-muted-foreground">did not fire</span>
                    </summary>
                    <div className="mt-2 space-y-2">
                      {r.branches.map((b, bi) => (
                        <div key={bi} className="space-y-1.5">
                          <p className="mono text-[11px] text-muted-foreground">branch: FROM {b.table}{b.group_by.length ? ` · GROUP BY ${b.group_by.join(", ")}` : ""}</p>
                          <div className="space-y-1">
                            {b.clauses.map((c, ci) => (
                              <div key={ci} className={`flex flex-wrap items-center gap-2 rounded px-2 py-1 text-xs ${c.pass ? "bg-emerald-500/10" : "bg-destructive/10"}`}>
                                {c.pass ? <Check className="size-3 text-emerald-500" /> : <X className="size-3 text-destructive" />}
                                <span className="mono">{c.field}</span>
                                <span className="text-muted-foreground">{opLabel[c.op] ?? c.op}</span>
                                <span className="mono">{JSON.stringify(c.expected)}</span>
                                <span className="text-muted-foreground">— actual:</span>
                                <span className="mono">{JSON.stringify(c.actual)}</span>
                                {c.note && <span className="text-[10px] text-amber-500">({c.note})</span>}
                              </div>
                            ))}
                            {b.aggs.map((a, ai) => (
                              <div key={ai} className={`rounded px-2 py-1 text-xs ${a.satisfiable_single ? "bg-emerald-500/10" : "bg-amber-500/10"}`}>
                                aggregation: <span className="mono">{a.text}</span>
                                {a.satisfiable_single
                                  ? " — satisfied by this single event"
                                  : " — needs more matching events inside the window before this rule can fire"}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                      <Link href={`/console/rules?rule=${r.ruleId}`} className="inline-block text-xs underline text-primary">open {r.ruleId} on the rule factory →</Link>
                    </div>
                  </details>
                ))}
                {applicable.length === 0 && (
                  <p className="text-sm text-muted-foreground">No rule declares <span className="mono">{String(result.event.event_type)}</span> as a source, so nothing was evaluated. Pick another log type, or author a rule for it on the <Link className="underline text-primary" href="/console/rules">rule factory</Link>.</p>
                )}
              </CardContent>
            </Card>
          )}

          {!result && (
            <Card>
              <CardContent className="flex flex-col items-center gap-2 py-10 text-muted-foreground">
                <FlaskConical className="size-8 opacity-40" />
                <p className="text-sm">Load an event and press Evaluate. Everything runs through the same engine the file analyser and proof runs use.</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
