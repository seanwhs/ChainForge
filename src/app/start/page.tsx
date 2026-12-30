import Link from "next/link";
import { PublicPage, H } from "@/components/public";
import { DiagramPlayer } from "@/components/diagram/player";

const WHO = [
  ["You watch for attacks (SOC analyst, detection engineer)", "Analyse your files, then Detection factory"],
  ["You check whether defences exist (auditor, security lead)", "Control posture"],
  ["You design systems (architect)", "Blast radius"],
  ["You prepare a team for incidents", "Tabletop"],
];
const PARTS = [
  ["Analyse your files", "Did anything in these logs look like an attack?", "After exporting logs"],
  ["Detection factory", "What rules would spot these attacks, written for my tools?", "Setting up monitoring"],
  ["Control posture", "Which protections do we have, and what is missing?", "Audits and planning"],
  ["Blast radius", "If one thing is broken into, what else is reachable?", "Design reviews"],
  ["Tabletop", "Would our people know what to do?", "Practice sessions"],
  ["Registry studio", "Is the underlying catalogue consistent?", "Maintaining the content (advanced)"],
];

export default function StartPage() {
  return (
    <PublicPage title="What is Greymatter Chain Forge?" intro="Greymatter Chain Forge is a practice and checking tool for security teams whose organisation uses AI agents. It helps you ask: could someone chain small weaknesses together to reach our data, and would we notice?">
      <section><H>The idea in one picture</H><DiagramPlayer id="pipeline" />
        <p className="mt-4">A <b>log</b> is a diary that software keeps: who signed in, which tool an AI agent called, which data was read. A <b>rule</b> is a description of something suspicious, such as a tool call with no sign-in. Greymatter Chain Forge checks the diary against the rules.</p></section>
      <section><H>Why it matters</H>
        <p>Attacks on AI systems often take several ordinary-looking steps: a stolen login, a changed workflow, an agent asked to run a query, then data leaving. Each step is easy to miss alone. Greymatter Chain Forge lays those steps out as a chain of twelve stages, so you can see which ones you can detect or block.</p></section>
      <section><H>Who it is for, and where to begin</H>
        <ul className="space-y-3">{WHO.map(([a, b]) => <li key={a} className="border-l-4 border-primary pl-3"><b>{a}</b><br />Begin with: {b}</li>)}</ul></section>
      <section><H>What each part answers, and when to use it</H>
        <dl className="space-y-3">{PARTS.map(([n, q, w]) => <div key={n}><dt className="font-bold">{n}</dt><dd>{q}<br /><span className="text-muted-foreground">When: {w}</span></dd></div>)}</dl></section>
      <section><H>How to start</H>
        <ol className="list-decimal space-y-2 pl-5">
          <li><Link className="text-primary underline" href="/demo">Read the explained demo</Link>. Nothing to upload.</li>
          <li><Link className="text-primary underline" href="/logs">Make a practice log file</Link>.</li>
          <li><Link className="text-primary underline" href="/console/analyze">Upload it</Link> and read the findings.</li>
          <li>Try your own logs once the practice run makes sense.</li>
        </ol></section>
      <section><H>What it cannot do</H><p>It does not watch your systems live, scan your network or block attacks. It checks files you give it and records answers you type. The built-in data is made up for learning.</p></section>
    </PublicPage>
  );
}
