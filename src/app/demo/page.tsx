import Link from "next/link";
import { PublicPage } from "@/components/public";
import { analyseEvents } from "@/lib/engine/upload";
import { events, lists, registry, rulesBundle } from "@/lib/service";
import { DiagramPlayer } from "@/components/diagram/player";
import { Stepper } from "./stepper";

const TYPES: Record<string, [string, string]> = {
  "TELEM-008": ["MCP tool server", "which tool was called, and whether the caller was allowed"],
  "TELEM-009": ["Credential broker", "which password was issued, for how long, and by what sign-in"],
  "TELEM-010": ["Database", "which account signed in, and from which machine"],
};
const DEEP: [string, string, string][] = [
  ["04:20, first tool call", "agent_identity is empty and authorized is false: the server ran a request from a caller it could not name. The tool and arguments show a look around for other database servers. session_id “mcp-sess-unbound” ties it to the next call.", "Flagged by the MCP rule."],
  ["04:21, second tool call", "Same session, still unidentified. warehouse.exec with OPENQUERY means one warehouse is being used to reach another. The details are redacted, which a good logger does with sensitive values.", "Flagged by the MCP rule."],
  ["04:22, credential issued", "ttl_seconds 86400 is 24 hours. issuer_auth “None” means nothing checked who asked. audience “*” means it is not limited to one destination. The scope allows reading and writing.", "Flagged by the MCP rule."],
  ["04:23, database sign-in", "The new account signs in to warehouse wh-a from a sandbox machine. The database rule looks for one account used from more than one machine or server within an hour, so a single sign-in does not trigger it. Linking it to the 04:22 credential takes a person, or a better rule.", "Not flagged."],
];
const DASH = [
  ["Chain strip", "The twelve stages of an attack. Your demo story sits mainly at stage 08, MCP authentication weakness."],
  ["57 controls, 13 detections, 30 AI threats", "The size of the sample catalogue."],
  ["12/13 rules proven", "Rules that caught at least one sample attack without more false alarms than hits."],
  ["8/9 cross-check", "For 9 prewritten sample alerts, the named rule also caught attack records in 8."],
  ["Stage table", "Controls, preventive controls (Prev.), detections (Det.), log types (Tele.) and a weighted threat score (Risk) for each stage."],
  ["What needs attention", "The next gaps to work on, with links."],
];
const HISTORY = [
  ["Background", "A made-up company lets AI agents use internal tools through an MCP server, a go-between that passes their requests to systems such as a data warehouse."],
  ["The weakness", "The server does not insist that callers sign in, and it can hand out database passwords that last a full day."],
  ["04:20", "Someone with no identity asks the warehouse which servers exist."],
  ["04:21", "The same session reaches across to a second warehouse server."],
  ["04:22", "A 24-hour database credential is issued with no sign-in check."],
  ["04:23", "That account signs in to the warehouse from a sandbox machine."],
];

export default function DemoPage() {
  const all = events();
  const attack = all.filter((e) => String(e.correlation_id).startsWith("corr-s4-") && e.event_type !== "TELEM-014");
  const normal = all.filter((e) => !String(e.correlation_id).startsWith("corr-s") && e.event_type !== "TELEM-014").slice(0, 40);
  const records = [...normal, ...attack];
  const report = analyseEvents(records, rulesBundle().rules as never, lists(), {}, "");
  const found = report.results.filter((r) => r.status === "matched");
  const isAttack = (row: string) => Number(row.slice(4)) > normal.length;
  const flagged = new Set(found.flatMap((r) => r.rows));
  const caught = [...flagged].filter(isAttack).length;
  const counts = Object.entries(records.reduce<Record<string, number>>((c, r) => ({ ...c, [String(r.event_type)]: (c[String(r.event_type)] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const detections = (registry().doc as unknown as { detections: { id: string; stageIds: string[] }[] }).detections;
  const stages = new Set(found.filter((r) => r.rows.some(isAttack)).flatMap((r) => detections.find((d) => d.id === r.id)?.stageIds ?? []));
  const tiles: [string, number][] = [["Records checked", records.length], ["Rules matched", found.length], ["Records flagged", flagged.size], ["Flagged from the attack", caught]];

  const steps = [
    <div key="h" className="space-y-6"><DiagramPlayer id="attack" /><ol className="space-y-3 border-l-2 border-primary pl-4">{HISTORY.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol></div>,
    <div key="d" className="space-y-4">
      <p>Each system writes down what it does. For this demo we gathered {records.length} records: {normal.length} from normal work and {attack.length} from the attack.</p>
      <ul className="space-y-2">{Object.entries(TYPES).map(([id, [src, what]]) => <li key={id}><b>{src}</b> ({id}) records {what}.</li>)}</ul>
      <p>Here is the first attack record. <code>agent_identity: null</code> means nobody was identified, and <code>authorized: false</code> means the caller had no permission.</p>
      <h3 className="font-bold">The four attack records, one at a time</h3>
      <p className="text-sm text-muted-foreground">Every record has ts (when, in UTC) and event_type (which kind of log). event_id and correlation_id are labels in the sample data. The correlation_id marks records as part of the attack; your real logs will not come pre-labelled.</p>
      {attack.map((r, n) => <details key={n} open={n === 0} className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">{DEEP[n]?.[0]} ({String(r.event_type)})</summary><p className="my-2">{DEEP[n]?.[1]} <b>{DEEP[n]?.[2]}</b></p><pre className="overflow-x-auto text-xs">{JSON.stringify(r, null, 2)}</pre></details>)}
      <p className="text-sm text-muted-foreground">The sample data also holds a prewritten alert (TELEM-014) for this story. It is left out here so the rules have to find the attack themselves.</p>
      <p><Link className="text-primary underline" href="/logs">See how to write code that produces records like this</Link>.</p>
    </div>,
    <div key="a" className="space-y-3">
      <p>A rule is a question asked of every record of the right type. One of them, in plain words:</p>
      <ul className="list-disc pl-5"><li>Was a tool called without permission, or with no identity?</li><li>Or was a credential issued with no sign-in check, or lasting more than one hour?</li></ul>
      <pre className="overflow-x-auto rounded-lg border p-3 text-xs">{"authorized = false OR agent_identity IS NULL\nissuer_auth = 'None' OR ttl_seconds > 3600"}</pre>
      <p>If the answer is yes, the record is flagged. The app asked the questions of all its rules against these {records.length} records.</p>
    </div>,
    <ul key="f" className="space-y-3">{caught < attack.length && <li><b>What was missed:</b> {attack.length - caught} of {attack.length} attack records raised no flag. No set of rules catches everything, so read the records around a match too.</li>}{found.map((r) => {
      const real = r.rows.filter(isAttack).length;
      return <li key={r.id} className="rounded-lg border p-3"><b>{r.title}</b> ({r.severity})<br />{r.count} records flagged, {real} from the attack.{real === 0 && <p className="text-amber-600 dark:text-amber-400">A false alarm: these are normal records. A person has to check every match.</p>}</li>;
    })}</ul>,
    <div key="b" className="space-y-5">
      <p>This is a summary of the demo file only.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{tiles.map(([k, v]) => <div key={k} className="rounded-xl border bg-card p-3"><div className="font-display text-3xl font-extrabold text-primary">{v}</div><div className="text-sm">{k}</div></div>)}</div>
      <div><h3 className="font-bold">Records by type</h3>{counts.map(([t, n]) => <div key={t} className="mt-1 flex items-center gap-2 text-xs"><span className="w-20">{t}</span><span className="h-3 rounded bg-primary" style={{ width: `${(n / counts[0][1]) * 65}%` }} /><span>{n}</span></div>)}</div>
      <div><h3 className="font-bold">Where on the attack chain</h3><ol className="mt-2 grid grid-cols-6 gap-1">{Array.from({ length: 12 }, (_, n) => { const on = stages.has(`STAGE-${String(n + 1).padStart(2, "0")}`); return <li key={n} className={`rounded border py-2 text-center text-sm ${on ? "bg-primary font-bold text-primary-foreground" : ""}`}>{n + 1}{on && <span className="sr-only"> flagged</span>}</li>; })}</ol><p className="mt-1 text-sm text-muted-foreground">Highlighted stages are linked to a rule that flagged attack records.</p></div>
      <div><h3 className="font-bold">What to do next</h3><p>Block the unknown session, replace the issued credential, require sign-in on the tool server and shorten how long credentials last.</p></div>
      <p>Press Next to see how this story connects to the console dashboard.</p>
    </div>,
    <div key="c" className="space-y-4">
      <p>The console dashboard shows the whole sample catalogue and your saved work. It does not load the demo file, but your story has a place on it. This is what you will see:</p>
      <dl className="space-y-2">{DASH.map(([k, v]) => <div key={k} className="border-l-4 border-primary pl-3"><dt className="font-bold">{k}</dt><dd>{v}</dd></div>)}</dl>
      <p><Link className="inline-block rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground" href="/console/metrics?from=demo">Finish: open the dashboard</Link></p>
      <p className="text-sm text-muted-foreground">You may be asked to sign in first.</p>
    </div>,
  ];

  return (
    <PublicPage title="Guided demo: an AI tool server is misused" intro="Six steps, from what happened to what you would see and do. Everything here is made up, and the matching uses the same analysis code as file uploads.">
      <Stepper titles={["History", "Data collected", "Analysis", "Findings", "Summary", "Dashboard"]} steps={steps} />
    </PublicPage>
  );
}
