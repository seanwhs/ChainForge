"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Stat } from "@/components/page-header";
import { api, post, download, openReport, fetchFile, humanBytesSafe } from "@/lib/client";

interface Finding { severity: string; code: string; message: string; location: string }
interface ValidateResult {
  label: string; kind: string; findings: Finding[]; passed: boolean;
  counts: Record<string, number>; graph_stats: { ids: number; edges: number }; by_severity: Record<string, number>;
}
interface Artifact { key: string; name: string; file: string; size: number; preview: string }

const FINDING_TONE: Record<string, string> = { critical: "text-destructive", high: "text-destructive", medium: "text-amber-500", low: "text-sky-400", info: "text-muted-foreground" };

export default function StudioPage() {
  const [validation, setValidation] = useState<ValidateResult | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [schema, setSchema] = useState<Record<string, Array<{ name: string; type: string; observed: number }>> | null>(null);
  const [exports_, setExports] = useState<Array<{ file: string; size: number; kind: string; at: string }>>([]);
  const [kinds, setKinds] = useState<string[]>(["portal", "slides", "quiz", "traceability"]);
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState<{ name: string; content: string } | null>(null);

  const loadStatic = useCallback(() => {
    post<ValidateResult>("/api/studio/validate", {}).then(setValidation).catch((e) => toast.error(e.message));
    post<{ schema: Record<string, Array<{ name: string; type: string; observed: number }>> }>("/api/studio/inspect", {})
      .then((r) => setSchema(r.schema)).catch(() => {});
    api<{ files: typeof exports_ }>("/api/exports").then((r) => setExports(r.files)).catch(() => {});
  }, []);
  useEffect(() => { loadStatic(); }, [loadStatic]);

  const generate = async (all: boolean) => {
    try {
      const res = await post<{ artefacts: Artifact[]; label: string; integrity: { passed: boolean; findings: Finding[] } }>("/api/studio/generate", {
        kinds: all ? undefined : kinds,
      });
      setArtifacts(res.artefacts);
      toast.success(`${res.artefacts.length} artifact(s) generated from ${res.label}`);
      const e = await api<{ files: typeof exports_ }>("/api/exports");
      setExports(e.files);
    } catch (err) { toast.error((err as Error).message); }
  };

  const validatePasted = async () => {
    try {
      const res = await post<ValidateResult>("/api/studio/validate", { raw: pasted, label: "pasted" });
      toast[res.passed ? "success" : "warning"](res.passed ? `${res.kind} passes integrity checks` : `${res.kind} has critical/high findings`);
      setValidation(res);
    } catch (e) { toast.error((e as Error).message); }
  };

  const loadCaseStudy = async () => {
    toast.info("The validate endpoint already reads the case-study registry when no raw document is pasted — press Validate above with the paste box empty.");
  };

  const openArtifact = async (a: Artifact) => {
    try {
      const content = await fetchFile(a.file);
      setPreview({ name: a.file, content });
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="M5 · docs-as-data"
        title="Registry studio"
        lede="One canonical model → many consistent outputs. Integrity checks and generators are generic over any registry-shaped document."
      />

      {validation && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <Stat label="integrity" value={validation.passed ? "pass" : "issues"} tone={validation.passed ? "ok" : "bad"} />
          <Stat label="kind" value={validation.kind} tone="info" />
          <Stat label="declared ids" value={validation.graph_stats.ids} tone="info" />
          <Stat label="critical/high" value={(validation.by_severity.critical ?? 0) + (validation.by_severity.high ?? 0)} tone={(validation.by_severity.critical ?? 0) + (validation.by_severity.high ?? 0) > 0 ? "bad" : "ok"} />
          <Stat label="controls" value={validation.counts.controls ?? 0} tone="info" />
          <Stat label="stages" value={validation.counts.stages ?? 0} tone="info" />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="font-display flex items-center gap-2">
              {validation?.passed ? <CheckCircle2 className="size-4 text-primary" /> : <XCircle className="size-4 text-destructive" />}
              Integrity of the canonical registry
            </CardTitle>
            <CardDescription>{validation ? `${validation.findings.length} finding(s) · ${validation.graph_stats.ids} ids` : "checking…"}</CardDescription>
          </CardHeader>
          <CardContent className="max-h-64 space-y-1.5 overflow-auto">
            {(validation?.findings ?? []).map((f, i) => (
              <p key={i} className="flex items-baseline gap-2 text-xs">
                <Badge variant="outline" className={`shrink-0 text-[10px] ${FINDING_TONE[f.severity]}`}>{f.severity}</Badge>
                <span className="mono text-muted-foreground">{f.code}</span>
                <span className="flex-1">{f.message}</span>
                <span className="mono text-[10px] text-muted-foreground">{f.location}</span>
              </p>
            ))}
            {validation?.findings.length === 0 && <p className="text-xs text-primary">No findings — the model is structurally sound.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="font-display">Publish from this registry</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {["portal", "slides", "quiz", "flashcards", "openapi", "traceability", "prose"].map((k) => (
                <label key={k} className="flex items-center gap-1.5 text-xs">
                  <Checkbox checked={kinds.includes(k)} onCheckedChange={(v) => setKinds(v ? [...kinds, k] : kinds.filter((x) => x !== k))} />
                  {k}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <Button onClick={() => generate(false)} disabled={kinds.length === 0}>Generate artifacts</Button>
              <Button variant="outline" onClick={() => generate(true)}>Select all &amp; generate</Button>
            </div>
            {artifacts.length > 0 && (
              <div className="grid gap-2">
                {artifacts.map((a) => (
                  <div key={a.file} className="rounded border p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium">{a.name}</span>
                      <div className="flex gap-1.5">
                        <span className="mono text-[10px] text-muted-foreground">{humanBytesSafe(a.size)}</span>
                        <Button size="sm" variant="ghost" className="h-6 text-[10px]" onClick={() => openArtifact(a)}>preview</Button>
                        <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => download(a.file)}>download</Button>
                      </div>
                    </div>
                    <pre className="code-block mt-1.5 max-h-24 text-[10px]">{a.preview}</pre>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="font-display">Run it on a different model</CardTitle>
            <CardDescription>Paste any registry- or inventory-shaped JSON.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            <Textarea value={pasted} onChange={(e) => setPasted(e.target.value)} className="mono min-h-32 text-xs" placeholder='{"nodes": [...], "edges": [...], "controls": [...]}' />
            <div className="flex gap-2">
              <Button onClick={validatePasted} disabled={!pasted.trim()}>Validate pasted document</Button>
              <Button variant="ghost" onClick={loadCaseStudy}>Load the case-study registry</Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="font-display">Model shape (inferred)</CardTitle></CardHeader>
          <CardContent className="max-h-64 space-y-2 overflow-auto">
            {schema && Object.entries(schema).map(([key, fields]) => (
              <div key={key}>
                <div className="eyebrow">{key} · {fields.length} fields observed</div>
                <p className="mono text-[11px] text-muted-foreground">{fields.slice(0, 12).map((f) => f.name).join(" · ")}{fields.length > 12 ? " · …" : ""}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="font-display">Generated exports on this machine</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>File</TableHead><TableHead>Kind</TableHead><TableHead className="text-right">Size</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {exports_.map((f) => (
                <TableRow key={f.file}>
                  <TableCell className="mono text-xs">{f.file}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{f.kind}</TableCell>
                  <TableCell className="mono text-right text-xs">{humanBytesSafe(f.size)}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" className="h-6 text-[10px]" onClick={() => openReport(f.file)}>open</Button>
                    <Button size="sm" variant="outline" className="ml-1 h-6 text-[10px]" onClick={() => download(f.file)}>download</Button>
                  </TableCell>
                </TableRow>
              ))}
              {exports_.length === 0 && <TableRow><TableCell colSpan={4} className="text-xs text-muted-foreground">No artifacts generated yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Sheet open={preview !== null} onOpenChange={(v) => !v && setPreview(null)}>
        <SheetTrigger asChild><span /></SheetTrigger>
        <SheetContent className="w-full sm:max-w-2xl">
          <SheetHeader><SheetTitle>{preview?.name}</SheetTitle><SheetDescription>Stored in the exports table (Neon).</SheetDescription></SheetHeader>
          <pre className={`mt-4 max-h-[75vh] overflow-auto rounded-lg p-4 text-[11px] leading-relaxed ${preview?.name.endsWith(".html") ? "paper" : "code-block"}`}>
            {preview?.content}
          </pre>
        </SheetContent>
      </Sheet>
    </div>
  );
}
