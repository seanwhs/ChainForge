"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { analyseEvents } from "@/lib/engine/upload";

type Events = ReturnType<typeof analyseEvents> & { kind: "events"; file: string };
type Inventory = { kind: "inventory"; file: string; inventory: { nodes: unknown[] }; analysis: Record<string, unknown> };

function save(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text]));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function markdown(r: Events) {
  const line = (x: Events["results"][number]) =>
    `## ${x.id} ${x.title}\n- Severity: ${x.severity}\n- Result: ${x.status} (${x.count} records)\n${x.reason ? `- Note: ${x.reason}\n` : ""}${x.rows.length ? `- Rows (first 50): ${x.rows.join(", ")}\n` : ""}${x.sampleLists.length ? `- Caution: used sample allow-lists (${x.sampleLists.join(", ")})\n` : ""}`;
  return `# Detection report: ${r.file}\n\nGenerated ${new Date().toISOString()}\nRecords: ${r.records}. Unrecognised event type: ${r.unrecognised}.\nMatches are leads to investigate, not confirmed incidents. No match does not show the environment is safe.\n\n${r.results.map(line).join("\n")}`;
}

export default function AnalysePage() {
  const [sources, setSources] = useState<Record<string, string[]>>({});
  const [sample, setSample] = useState<unknown[]>([]);
  const [eventType, setEventType] = useState("");
  const [listsText, setListsText] = useState("");
  const [renames, setRenames] = useState("");
  const [report, setReport] = useState<Events | Inventory | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/analyze").then((r) => r.json()).then((d) => { setSources(d.sources ?? {}); setSample(d.sample ?? []); })
      .catch(() => setMessage("Could not load the field reference. Reload the page."));
  }, []);

  async function run(file?: File) {
    if (!file) return;
    setReport(null);
    if (file.size > 3_000_000) return setMessage("That file is over 3 MB. Split it and try again.");
    setMessage("Analysing…");
    try {
      const res = await fetch("/api/analyze", { method: "POST", body: JSON.stringify({ name: file.name, text: await file.text(), eventType, lists: listsText, renames }) });
      const data = await res.json();
      if (!res.ok || data.error) return setMessage(data.detail ?? data.error);
      setReport({ ...data, file: file.name });
      setMessage("");
    } catch {
      setMessage("The upload failed. Check your connection and try a smaller file.");
    }
  }

  const found = report?.kind === "events" ? report.results : [];
  return (
    <div className="max-w-4xl space-y-6 text-sm">
      <header>
        <h1 className="font-display text-3xl font-extrabold">Analyse your files</h1>
        <p className="mt-2 text-muted-foreground">Upload logs (JSON, JSONL or CSV) to run the detection rules, or an inventory (JSON) to map blast radius. Log files are processed and not stored. Inventories are saved so you can open them in Blast radius. Remove secrets and personal data first.</p>
      </header>

      <section className="space-y-3 rounded-lg border p-4">
        <label className="block">Event type for records that have no <code>event_type</code> field
          <select value={eventType} onChange={(e) => setEventType(e.target.value)} className="mt-1 block rounded-md border bg-background p-2">
            <option value="">Leave as they are</option>
            {Object.keys(sources).map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        {eventType && <p className="text-muted-foreground">Fields used by these rules: {sources[eventType]?.join(", ")}</p>}
        <label className="block">Rename your fields (optional, one per line, such as username=user)
          <textarea value={renames} onChange={(e) => setRenames(e.target.value)} className="mt-1 block h-16 w-full rounded-md border bg-background p-2 font-mono text-xs" />
        </label>
        <label className="block">Your allow-lists (optional JSON, such as {`{"trusted_ranges": ["10.0.0.0/8"]}`})
          <textarea value={listsText} onChange={(e) => setListsText(e.target.value)} className="mt-1 block h-20 w-full rounded-md border bg-background p-2 font-mono text-xs" />
        </label>
        <label className="block font-semibold">Choose a file to analyse
          <input type="file" accept=".json,.jsonl,.ndjson,.csv" className="mt-1 block" onChange={(e) => { run(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <Button disabled={!sample.length} onClick={() => run(new File([JSON.stringify((sample as Record<string, unknown>[]).filter((e) => String(e.correlation_id).startsWith("corr-s4-") && e.event_type !== "TELEM-014"))], "demo-attack.json"))}>Try the demo attack now</Button>{" "}
        <Button variant="outline" disabled={!sample.length} onClick={() => save("chainforge-sample-events.json", JSON.stringify(sample, null, 1))}>Download sample log file</Button>
      </section>

      <p role="status">{message}</p>

      {report?.kind === "inventory" && (
        <section className="space-y-3">
          <p>Inventory read: {report.inventory.nodes.length} nodes. <Link href="/console/blast" className="text-primary underline">Explore it in Blast radius</Link></p>
          <Button onClick={() => save("blast-report.json", JSON.stringify(report, null, 2))}>Download full report (JSON)</Button>
        </section>
      )}

      {report?.kind === "events" && (
        <section className="space-y-3">
          <p className="font-semibold">{report.records} records: {found.filter((x) => x.status === "matched").length} rules matched, {found.filter((x) => x.status === "no match").length} did not, {found.filter((x) => x.status === "not run").length} could not run, {found.filter((x) => x.status === "inconclusive").length} were inconclusive. {report.unrecognised} records had an unrecognised type.</p>
          <p className="text-muted-foreground">A match is a lead to investigate. No match does not mean you are safe.</p>
          <div className="flex gap-2">
            <Button onClick={() => save("detection-report.md", markdown(report))}>Download report (Markdown)</Button>
            <Button variant="outline" onClick={() => save("detection-report.json", JSON.stringify(report, null, 2))}>Download JSON</Button>
          </div>
          {[...found].sort((a, b) => ["matched", "inconclusive", "no match", "not run"].indexOf(a.status) - ["matched", "inconclusive", "no match", "not run"].indexOf(b.status)).map((x) => (
            <details key={x.id} className={`rounded-lg border p-3 ${x.status === "matched" ? "border-destructive" : ""}`}>
              <summary className="cursor-pointer">{x.title}: {x.status}{x.count ? `, ${x.count} records` : ""} ({x.severity})</summary>
              <p className="mt-2 text-muted-foreground">{x.id}. Reads {x.sources.join(", ")}. {x.reason}</p>
              {x.sampleLists.length > 0 && <p className="text-amber-500">Used sample allow-lists: {x.sampleLists.join(", ")}. Add yours and run again.</p>}
              {x.evidence.length > 0 && <pre className="mt-2 overflow-x-auto text-xs">{JSON.stringify(x.evidence, null, 2)}</pre>}
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
