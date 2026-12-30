"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, PlayCircle, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { PageHeader, Stat } from "@/components/page-header";
import { useChain, useChainMeasure } from "@/components/console-shell";
import { api, post, download, type ChainMeasureRow } from "@/lib/client";

interface RulePublic {
  id: string; title?: string; description?: string; severity: string;
  stageIds: string[]; controlIds: string[]; sources: string[]; declared_sources: string[];
  tables: string[]; ok: boolean; issues: string[]; named_lists: string[]; branch_count: number;
  fields: string[]; field_gaps: Record<string, string[]>;
  aggregations: Array<{ spec: string }>;
}
interface VerifyResult {
  ruleId: string; title?: string; severity: string; sources: string[]; status: "proven" | "noisy" | "unproven";
  hits_total: number; hits_attack: number; hits_baseline: number; precision: number;
  scenarios_proven: string[]; groups: Array<{ group: Record<string, unknown>; agg: { fn: string; field: string; cmp: string; value: unknown }; observed: number }>;
}
interface RenderResponse {
  rule: RulePublic;
  renders: Record<string, string>;
  notes: string[];
}

const SEV_TONE: Record<string, "ok" | "warn" | "bad" | "info"> = { critical: "bad", high: "warn", medium: "info", low: "ok" };
const STATUS_TONE: Record<string, "ok" | "warn" | "bad"> = { proven: "ok", noisy: "warn", unproven: "bad" };

function StatusBadge({ status }: { status?: string }) {
  if (!status) return <Badge variant="outline">—</Badge>;
  const tone = STATUS_TONE[status] ?? "info";
  return <Badge variant="outline" className={tone === "ok" ? "text-primary" : tone === "bad" ? "text-destructive" : "text-amber-500"}>{status}</Badge>;
}

export default function RulesPage() {
  const [rules, setRules] = useState<RulePublic[]>([]);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [verify, setVerify] = useState<{ results: VerifyResult[]; crosscheck: Array<Record<string, unknown>>; summary: Record<string, unknown> } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [render, setRender] = useState<RenderResponse | null>(null);
  const [dialect, setDialect] = useState("sigma");
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  const [ciLog, setCILog] = useState<string | null>(null);
  const [exportInfo, setExportInfo] = useState<{ zip: string; files: number; verification: Record<string, unknown> } | null>(null);
  const [authorLogic, setAuthorLogic] = useState("");
  const [authorTitle, setAuthorTitle] = useState("Ad-hoc detection");
  const [authorResult, setAuthorResult] = useState<{ renders: Record<string, string>; verification: VerifyResult; rule: RulePublic; integrity?: Record<string, unknown> } | null>(null);
  const [authorDialect, setAuthorDialect] = useState("spl");
  const { stages, selected: chainStage, setSelected } = useChain();

  const loadCore = useCallback(() => {
    api<{ rules: RulePublic[]; summary: Record<string, unknown> }>("/api/rules").then((r) => { setRules(r.rules); setSummary(r.summary); }).catch((e) => toast.error(e.message));
    api<typeof verify>("/api/rules/verify").then(setVerify).catch(() => {});
  }, []);

  useEffect(() => { loadCore(); }, [loadCore]);
  useEffect(() => {
    if (chainStage !== null) setStageFilter(chainStage);
  }, [chainStage]);

  useEffect(() => {
    if (!selectedId) { setRender(null); return; }
    api<RenderResponse>(`/api/rules/render?rule=${encodeURIComponent(selectedId)}`).then(setRender).catch((e) => toast.error(e.message));
  }, [selectedId]);

  const resultsByRule = useMemo(() => {
    const map: Record<string, VerifyResult> = {};
    for (const r of verify?.results ?? []) map[r.ruleId] = r;
    return map;
  }, [verify]);

  // chain measure: per-stage proof coverage
  const measure = useMemo(() => {
    if (!verify || !rules.length) return null;
    const rows: Record<string, ChainMeasureRow> = {};
    for (const s of stages) {
      const stageRules = rules.filter((r) => r.stageIds.includes(s.id));
      const proven = stageRules.filter((r) => resultsByRule[r.id]?.status === "proven").length;
      const pct = stageRules.length ? (100 * proven) / stageRules.length : 0;
      rows[s.id] = {
        state: stageRules.length === 0 ? "gap" : pct === 100 ? "proven" : pct >= 40 ? "partial" : "gap",
        pct,
        detail: stageRules.length ? `${proven}/${stageRules.length} proven` : "no detections",
      };
    }
    return rows;
  }, [stages, rules, verify, resultsByRule]);
  useChainMeasure(measure);

  const shown = stageFilter ? rules.filter((r) => r.stageIds.includes(stageFilter)) : rules;
  const sel = selectedId ?? shown[0]?.id ?? null;
  const selResult = sel ? resultsByRule[sel] : undefined;
  const s = verify?.summary;

  const runCi = async () => {
    try {
      const res = await post<{ log: string; exit_code: number }>("/api/rules/test", { fail_on: "unproven" });
      setCILog(res.log);
      toast[res.exit_code === 0 ? "success" : "warning"](res.exit_code === 0 ? "CI gate passes" : "CI gate would fail the pipeline");
    } catch (e) { toast.error((e as Error).message); }
  };
  const exportPack = async () => {
    try {
      const res = await post<{ zip: string; files: number; verification: Record<string, unknown> }>("/api/rules/export");
      setExportInfo(res);
    } catch (e) { toast.error((e as Error).message); }
  };
  const runAuthor = async () => {
    try {
      const res = await post<{ renders: Record<string, string>; verification: VerifyResult; rule: RulePublic; integrity?: Record<string, unknown> }>("/api/rules/add", {
        logic: authorLogic, title: authorTitle,
      });
      setAuthorResult(res);
      toast[res.verification.status === "proven" ? "success" : "warning"](
        res.verification.status === "proven" ? "Rule fires on attack telemetry" : `Rule status: ${res.verification.status}`,
      );
    } catch (e) { toast.error((e as Error).message); }
  };

  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("copied"));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="M1 · detection content pipeline"
        title="Rule factory"
        lede="Every registry detection is parsed to a predicate AST, rendered to four SIEM dialects, then proved against the synthetic attack/baseline split."
        actions={
          <>
            <Sheet>
              <SheetTrigger asChild><Button variant="outline" onClick={runCi}><PlayCircle className="mr-1.5 size-4" /> Run CI gate</Button></SheetTrigger>
              <SheetContent className="w-full sm:max-w-xl">
                <SheetHeader>
                  <SheetTitle>CI gate — rules/test</SheetTitle>
                  <SheetDescription>Same engine as <span className="mono">python3 cli.py rules test --fail-on unproven</span>. FAIL lines would fail the pipeline.</SheetDescription>
                </SheetHeader>
                {ciLog && <pre className="code-block mt-4 max-h-[70vh] text-[11px] leading-relaxed">{ciLog}</pre>}
              </SheetContent>
            </Sheet>
            <Sheet>
              <SheetTrigger asChild><Button variant="outline" onClick={exportPack}><Download className="mr-1.5 size-4" /> Export content pack</Button></SheetTrigger>
              <SheetContent className="w-full sm:max-w-xl">
                <SheetHeader>
                  <SheetTitle>Content pack</SheetTitle>
                  <SheetDescription>sigma/ · spl/ · esql/ · kql/ · rules.json (AST) · README — one file per rule.</SheetDescription>
                </SheetHeader>
                {exportInfo && (
                  <div className="mt-4 space-y-3">
                    <p className="text-sm">{exportInfo.files} files · verification {String(exportInfo.verification.proven ?? "")}/{String(exportInfo.verification.rules ?? "")} proven</p>
                    <Button onClick={() => download(exportInfo.zip)}>Download {exportInfo.zip}</Button>
                  </div>
                )}
              </SheetContent>
            </Sheet>
          </>
        }
      />

      {s && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="proven / rules" value={`${s.proven}/${s.rules}`} tone={s.proven === s.rules ? "ok" : "bad"} />
          <Stat label="attack events" value={String(s.attack_events)} tone="info" />
          <Stat label="baseline events" value={String(s.baseline_events)} tone="info" />
          <Stat label="total false positives" value={verify?.results.reduce((a, r) => a + r.hits_baseline, 0) ?? 0} tone="warn" />
          <Stat label="cross-check vs authored alerts" value={`${s.crosscheck_agreement}/${s.crosscheck_total}`} tone="ok" />
        </div>
      )}

      <Tabs defaultValue="rules">
        <TabsList>
          <TabsTrigger value="rules">Rules &amp; output</TabsTrigger>
          <TabsTrigger value="coverage">Coverage</TabsTrigger>
          <TabsTrigger value="proof">Proof run</TabsTrigger>
          <TabsTrigger value="author">Author a rule</TabsTrigger>
        </TabsList>

        {/* ---------------- rules & output ---------------- */}
        <TabsContent value="rules" className="mt-4 grid gap-4 lg:grid-cols-[1fr_430px]">
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="font-display">Generated rules</CardTitle>
              <div className="flex items-center gap-2">
                {stageFilter && (
                  <Badge variant="secondary" className="mono cursor-pointer" onClick={() => { setStageFilter(null); setSelected(null); }}>
                    stage filter: {stageFilter} ✕
                  </Badge>
                )}
                <Badge variant="outline">{shown.length} shown</Badge>
                <Badge variant="outline">{String(summary?.parsed ?? "?")}/{String(summary?.rules ?? "?")} parsed</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Rule</TableHead>
                    <TableHead>Detection</TableHead>
                    <TableHead>Sev</TableHead>
                    <TableHead>Proof</TableHead>
                    <TableHead className="text-right">A / B</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((r) => {
                    const v = resultsByRule[r.id];
                    return (
                      <TableRow key={r.id} className={`cursor-pointer ${sel === r.id ? "bg-primary/10" : ""}`} onClick={() => setSelectedId(r.id)}>
                        <TableCell className="mono text-primary">{r.id}</TableCell>
                        <TableCell>
                          <div className="font-medium">{r.title}</div>
                          <div className="text-xs text-muted-foreground">{r.tables.join(" · ")} — {r.sources.join(", ")}</div>
                        </TableCell>
                        <TableCell><Badge variant="outline" className={SEV_TONE[r.severity] === "bad" ? "text-destructive" : SEV_TONE[r.severity] === "warn" ? "text-amber-500" : "text-sky-400"}>{r.severity}</Badge></TableCell>
                        <TableCell><StatusBadge status={v?.status} /></TableCell>
                        <TableCell className="mono text-right tabular-nums">
                          <span className="text-primary">{v?.hits_attack ?? 0}</span>
                          <span className="text-muted-foreground"> / </span>
                          <span className={(v?.hits_baseline ?? 0) > 0 ? "text-destructive" : ""}>{v?.hits_baseline ?? 0}</span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="space-y-4">
            {render && (
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="mono text-sm text-primary">{render.rule.id} · {render.rule.title}</CardTitle>
                    <Button size="sm" variant="ghost" onClick={() => copy(render.renders[dialect])}><Copy className="size-3.5" /> Copy</Button>
                  </div>
                  <Tabs value={dialect} onValueChange={setDialect}>
                    <TabsList className="h-8 w-full">
                      {["sigma", "spl", "esql", "kql", "canonical"].map((d) => (
                        <TabsTrigger key={d} value={d} className="mono text-[11px]">{d}</TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="max-h-80">
                    <pre className="code-block whitespace-pre">{render.renders[dialect]}</pre>
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                  {selResult && (
                    <p className="mono mt-2 text-xs text-muted-foreground">
                      attack {selResult.hits_attack} · baseline {selResult.hits_baseline} · precision {selResult.precision}% · <StatusBadge status={selResult.status} />
                    </p>
                  )}
                  {render.notes.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-amber-500/90">
                      {render.notes.map((n, i) => <li key={i}>⚠ {n}</li>)}
                    </ul>
                  )}
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => { setAuthorLogic(String((render.rule as unknown as Record<string, unknown>)["logic"] ?? "")); setAuthorTitle(String(render.rule.title ?? "")); }}>Edit logic</Button>
                    <Button size="sm" variant="outline" onClick={() => copy(Object.values(render.renders).slice(0, 4).join("\n\n"))}>Copy all four dialects</Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-2"><CardTitle className="font-display text-base">Content assumptions</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                {((summary?.named_lists as string[]) ?? []).map((n) => (
                  <Badge key={n} variant="secondary" className="mono mr-1">{n}</Badge>
                ))}
                <Separator className="my-2" />
                <p>{String(summary?.with_aggregation ?? 0)} rule(s) rely on windowed aggregation thresholds.</p>
                {((summary?.field_gaps as Array<{ ruleId: string; source: string; missingFields: string[] }>) ?? []).map((g) => (
                  <p key={g.ruleId + g.source} className="text-amber-500/90">
                    <Badge variant="outline" className="mono mr-1 text-[10px]">{g.ruleId}</Badge>
                    {g.source} schema has no {g.missingFields.join(", ")} — the rule cannot see that signal
                  </p>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ---------------- coverage ---------------- */}
        <TabsContent value="coverage" className="mt-4">
          <Card>
            <CardHeader><CardTitle className="font-display">Detection coverage by stage</CardTitle></CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Stage</TableHead>
                    <TableHead>Rules</TableHead>
                    <TableHead className="text-right">Proven</TableHead>
                    <TableHead className="text-right">Telemetry</TableHead>
                    <TableHead className="text-right">Controls</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stages.map((st) => {
                    const stageRules = rules.filter((r) => r.stageIds.includes(st.id));
                    const proven = stageRules.filter((r) => resultsByRule[r.id]?.status === "proven").length;
                    return (
                      <TableRow key={st.id}>
                        <TableCell><span className="mono text-muted-foreground">{String(st.n).padStart(2, "0")}</span> {st.label}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {stageRules.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
                            {stageRules.map((r) => {
                              const status = resultsByRule[r.id]?.status;
                              return (
                                <button key={r.id} onClick={() => { setSelectedId(r.id); }} className="mono rounded border px-1.5 py-0.5 text-[10px] hover:border-primary">
                                  <span className={status === "proven" ? "text-primary" : status === "noisy" ? "text-amber-500" : "text-destructive"}>{r.id}</span>
                                </button>
                              );
                            })}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{proven}/{stageRules.length}</TableCell>
                        <TableCell className="text-right tabular-nums">{st.telemetry}</TableCell>
                        <TableCell className="text-right tabular-nums">{st.controls}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------- proof run ---------------- */}
        <TabsContent value="proof" className="mt-4 grid gap-4 lg:grid-cols-[1fr_380px]">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="font-display">Proof run log</CardTitle>
              <Button size="sm" variant="outline" onClick={runCi}>Re-run</Button>
            </CardHeader>
            <CardContent>
              <pre className="code-block max-h-[26rem] text-[11px] whitespace-pre-wrap">
                <span>
                  {verify?.results.map((r, i) => (
                    <div key={r.ruleId} className="flex items-baseline gap-2 py-0.5">
                      <Badge variant="outline" className={STATUS_TONE[r.status] === "ok" ? "text-primary" : STATUS_TONE[r.status] === "warn" ? "text-amber-500" : "text-destructive"}>
                        {r.status.toUpperCase()}
                      </Badge>
                      <span className="mono text-xs text-primary">{r.ruleId}</span>
                      <span className="text-xs">{r.title}</span>
                      <span className="mono text-xs text-muted-foreground ml-auto">
                        attack {r.hits_attack} · baseline {r.hits_baseline} · {r.precision}%{r.groups.length ? ` · ${r.groups.map((g) => `${g.agg.fn}(${g.agg.field})=${g.observed}`).join(", ")}` : ""}
                      </span>
                    </div>
                  ))}
                  <Separator className="my-2" />
                  <span className="mono text-xs">{s ? `summary: ${s.proven}/${s.rules} proven, ${s.noisy} noisy, ${(s.unproven as unknown as string[]).length} unproven, cross-check ${s.crosscheck_agreement}/${s.crosscheck_total}` : ""}</span>
                </span>
              </pre>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="font-display flex items-center gap-2 text-base"><ShieldCheck className="size-4 text-primary" /> Independent cross-check</CardTitle>
              <CardDescription>Registry-authored alert events (TELEM-014) vs the engine&apos;s own proof run.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {(verify?.crosscheck ?? []).map((c, i) => (
                <div key={i} className="flex items-baseline justify-between gap-2 rounded border px-2 py-1.5 text-xs">
                  <span className="mono text-muted-foreground">{String(c.correlation_id)}</span>
                  <span className="mono text-primary">{String(c.ruleId)}</span>
                  <Badge variant="outline" className={c.agrees ? "text-primary" : "text-destructive"}>{c.agrees ? "agrees" : "mismatch"}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------- author ---------------- */}
        <TabsContent value="author" className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle className="font-display">Author a rule</CardTitle>
              <CardDescription>
                Paste detection logic in the registry&apos;s SQL-ish form. Supported: AND/OR/NOT, IN (literal or named list),
                BETWEEN, IS NULL, LIKE, GROUP BY, HAVING count/sum/max/min/avg, WITHIN. Unparseable text is reported, never dropped.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={authorLogic}
                onChange={(e) => setAuthorLogic(e.target.value)}
                placeholder="SELECT user, source_ip FROM saml_events WHERE signature_valid = false GROUP BY user HAVING count(*) >= 2 WITHIN 15m"
                className="mono min-h-40 text-xs"
              />
              <div className="flex items-center gap-2">
                <Textarea value={authorTitle} onChange={(e) => setAuthorTitle(e.target.value)} className="min-h-9 text-sm" />
                <Button onClick={runAuthor}>Build and prove</Button>
              </div>
            </CardContent>
          </Card>
          {authorResult && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="font-display text-base">{authorResult.rule.id} — verification</CardTitle>
                <Tabs value={authorDialect} onValueChange={setAuthorDialect}>
                  <TabsList className="h-8">
                    {["spl", "sigma", "esql", "kql"].map((d) => <TabsTrigger key={d} value={d} className="mono text-[11px]">{d}</TabsTrigger>)}
                  </TabsList>
                </Tabs>
              </CardHeader>
              <CardContent className="space-y-2">
                <ul className="mono space-y-1 text-xs">
                  <li>status: <StatusBadge status={authorResult.verification.status} /></li>
                  <li>attack hits: <span className="text-primary">{authorResult.verification.hits_attack}</span></li>
                  <li>baseline / FP: <span className={authorResult.verification.hits_baseline ? "text-destructive" : ""}>{authorResult.verification.hits_baseline}</span></li>
                  <li>scenarios proven: {authorResult.verification.scenarios_proven.join(", ") || "—"}</li>
                  <li>parse issues: {authorResult.rule.issues.length ? authorResult.rule.issues.join("; ") : "none"}</li>
                </ul>
                <pre className="code-block max-h-60 text-[11px]">{authorResult.renders[authorDialect]}</pre>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
