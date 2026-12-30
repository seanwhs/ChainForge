import { readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { CodeTabs } from "./code-tabs";
import { PublicPage, H } from "@/components/public";
import { ruleFields, type UploadRule } from "@/lib/engine/upload";
import { events, registry, rulesBundle } from "@/lib/service";
import { Generator } from "./generator";

export default function LogsPage() {
  const files = [["JavaScript", "mcp_logger.js"], ["Python", "mcp_logger.py"], ["Java", "McpLogger.java"], ["C++", "mcp_logger.cpp"]]
    .map(([label, name]) => ({ label, name, code: readFileSync(join(process.cwd(), "public", "loggers", name), "utf8") }));
  const doc = registry().doc as unknown as Record<string, { id: string; name: string; source?: string; description?: string }[]>;
  const rules = rulesBundle().rules as unknown as UploadRule[];
  const types = doc.telemetryEvents.map((t) => ({ ...t, needs: [...new Set(rules.filter((r) => r.sources.includes(t.id)).flatMap(ruleFields))] })).filter((t) => t.needs.length);
  return (
    <PublicPage title="Where do logs come from?" intro="You usually do not need to write an application. Sign-in services, API gateways, databases and tool servers already keep logs. You export them, then rename the fields so Greymatter Chain Forge understands them.">
      <section><H>Option 1: make practice logs here</H><p className="mb-3">Made-up data, safe to share. Good for learning.</p>
        <Generator records={events().filter((e) => e.event_type !== "TELEM-014")} scenarios={doc.telemetryScenarios.map((s, i) => ({ n: i + 1, name: s.name, text: s.description ?? "" }))} /></section>
      <section><H>Option 2: use your real logs</H>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Get permission. Logs can hold personal and secret data.</li>
          <li>Pick one kind of log from the table below and ask its system owner for a CSV or JSON export.</li>
          <li><a className="text-primary underline" href="/chainforge-convert.py" download>Download the converter script</a> (needs Python 3). It renames your fields and adds the type code, on your own computer.</li>
          <li>Run it, then <Link className="text-primary underline" href="/console/analyze">upload the result</Link>.</li>
        </ol>
        <pre className="mt-3 overflow-x-auto rounded-lg border p-3 text-xs">python chainforge-convert.py export.csv TELEM-001 username=user ip=source_ip &gt; upload.jsonl</pre>
        <p className="mt-2 text-muted-foreground">Read <code>username=user</code> as: my column “username” is called “user” in Greymatter Chain Forge. Values must mean the same thing too, for example true or false for a signature check.</p></section>
      <section><H>Which logs, and which fields</H>
        <div className="space-y-3">{types.map((t) => <div key={t.id} className="rounded-lg border p-3"><b>{t.id}: {t.name}</b><br />Usually from: {t.source}<br />Fields the rules read: <code className="break-words text-xs">{t.needs.join(", ")}</code>
          <details className="mt-1"><summary className="cursor-pointer text-sm">Show an example record from the sample data</summary><pre className="overflow-x-auto text-xs">{JSON.stringify(events().find((e) => e.event_type === t.id), null, 2)}</pre></details></div>)}</div></section>
      <section><H>When to write code</H><p>Only if your own application does something important and records nothing, such as an AI agent calling tools. Then have it write one JSON line per action, with the time, who asked, which tool and the result, using the field names above. Never log passwords or tokens.</p></section>
      <p className="rounded-lg border border-primary bg-primary/10 p-3">Developer and not sure how to write a logger? <Link className="font-semibold underline" href="/logs/tutorial">Take the short tutorial</Link>.</p>
      <section><H>Logger examples</H>
        <p className="mb-3">Each example writes the four records of the demo attack (two tool calls, a credential and a database sign-in) and refuses a record that lacks a field the rules need. The values are deliberately suspicious, so the upload page has something to find. Run one, <Link className="text-primary underline" href="/console/analyze">upload events.jsonl</Link>, then replace the sample values with real ones from your code. For other log types, change the type code and use the fields listed above.</p>
        <CodeTabs files={files} /></section>
    </PublicPage>
  );
}
