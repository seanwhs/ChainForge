import Link from "next/link";

const GROUPS = [
  ["Learn", [["See an example", "Follow one attack, step by step.", "/demo"], ["Understand the idea", "What the app is and when to use it.", "/start"], ["Curriculum", "Competencies, chapters, labs and knowledge checks.", "/console/labs"], ["Glossary", "Every term, reference and documented omission.", "/glossary"]]],
  ["Check your own information", [["Get a log file", "Practice logs, or convert your own.", "/logs"], ["Check a file", "Upload it and read the findings.", "/console/analyze"], ["SOC cases", "Eight guided investigations over synthetic telemetry.", "/console/investigations"]]],
  ["Plan and practise", [["Find missing protections", "Answer a questionnaire and get a plan.", "/console/posture"], ["See what an attacker could reach", "Map the effect of one break-in.", "/console/blast"], ["Failure simulations", "What happens when a specific control fails.", "/console/resilience"], ["Rehearse an incident", "Run a timed team exercise.", "/console/ttx"]]],
  ["For experts", [["Detection rules", "View, test and export rules.", "/console/rules"], ["Rule sandbox", "Judge one event clause by clause.", "/console/sandbox"], ["Threat atlas", "Every threat with its stages, controls and frameworks.", "/console/threats"], ["Defense graph", "The attack path and its 51 documented interrupts.", "/console/graph"], ["Dashboard", "All stages and figures at once.", "/console/metrics"], ["Registry studio", "Validate the catalogue and publish from it.", "/console/studio"]]],
] as const;

export default function Home() {
  return (
    <div className="max-w-4xl space-y-8">
      <header><h1 className="font-display text-3xl font-extrabold">What would you like to do?</h1><p className="mt-2 text-muted-foreground">New here? Begin with “See an example”, or study the <Link className="underline text-primary" href="/console/labs">curriculum</Link> end to end.</p></header>
      {GROUPS.map(([title, items]) => (
        <section key={title}>
          <h2 className="font-display mb-3 text-xl font-bold">{title}</h2>
          <div className="grid gap-3 sm:grid-cols-2">{items.map(([t, d, h]) => (
            <Link key={h} href={h} className="rounded-xl border bg-card p-4 hover:border-primary"><b>{t}</b><p className="text-sm text-muted-foreground">{d}</p></Link>
          ))}</div>
        </section>
      ))}
    </div>
  );
}
