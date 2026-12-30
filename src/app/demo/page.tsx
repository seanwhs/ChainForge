import Link from "next/link";
import { PublicPage, H, Flow } from "@/components/public";
import { analyseEvents } from "@/lib/engine/upload";
import { events, lists, rulesBundle } from "@/lib/service";

export default function DemoPage() {
  const all = events();
  const attack = all.filter((e) => String(e.correlation_id).startsWith("corr-s4-"));
  const normal = all.filter((e) => !String(e.correlation_id).startsWith("corr-s") && e.event_type !== "TELEM-014").slice(0, 40);
  const records = [...normal, ...attack];
  const report = analyseEvents(records, rulesBundle().rules as never, lists(), {}, "");
  const found = report.results.filter((r) => r.status === "matched");
  return (
    <PublicPage title="Demo: an AI tool server is misused" intro="A made-up story, run through the real analysis code. In it, someone who never signed in reaches a server that lets AI agents use company tools (an MCP server), then uses it to get at a data warehouse.">
      <section><H>Step 1: what happens</H><p>The server should only accept known clients. An unknown one connects, calls warehouse tools and causes a database credential to be issued. Nothing crashes and nobody is told. The only trace is in the logs.</p><div className="mt-4"><Flow /></div></section>
      <section><H>Step 2: what the logs look like</H>
        <p>This file holds {records.length} records: {normal.length} normal ones and {attack.length} from the attack. Here are two from the attack. Each name on the left is a field.</p>
        <pre className="mt-3 overflow-x-auto rounded-lg border p-3 text-xs">{JSON.stringify(attack.slice(0, 2), null, 2)}</pre></section>
      <section><H>Step 3: what the rules found</H>
        <p>Greymatter Chain Forge ran its rules and {found.length} matched:</p>
        <ul className="mt-3 space-y-3">{found.map((r) => <li key={r.id} className="rounded-lg border border-destructive p-3"><b>{r.title}</b><br />Severity {r.severity}. {r.count} matching records ({r.rows.slice(0, 8).join(", ")}).<br />{r.rows.every((id) => Number(id.slice(4)) <= normal.length)
          ? <span className="text-amber-500">All of these are normal records, so this is a false alarm. Real rules do this too, which is why a person checks each match.</span>
          : r.rows.some((id) => Number(id.slice(4)) <= normal.length) ? "These include both normal and attack records." : "All of these belong to the attack."}</li>)}</ul></section>
      <section><H>Step 4: what you would do next</H>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Open the matching records and check who, when and from where.</li>
          <li>Ask whether there is an innocent reason. A match is a lead, not proof.</li>
          <li>If there is none, follow your incident process: cut off the client and replace the issued credential.</li>
          <li>Then fix the cause, for example by requiring sign-in on the tool server.</li>
        </ol></section>
      <section><H>Try it yourself</H><p><Link className="text-primary underline" href="/logs">Build this file on the Get logs page</Link> (choose the MCP scenario), then <Link className="text-primary underline" href="/console/analyze">upload it</Link>.</p></section>
    </PublicPage>
  );
}
