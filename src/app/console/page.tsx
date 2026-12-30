import Link from "next/link";

const GROUPS = [
  ["Learn", [["See an example", "Follow one attack, step by step.", "/demo"], ["Understand the idea", "What the app is and when to use it.", "/start"]]],
  ["Check your own information", [["Get a log file", "Practice logs, or convert your own.", "/logs"], ["Check a file", "Upload it and read the findings.", "/console/analyze"]]],
  ["Plan and practise", [["Find missing protections", "Answer a questionnaire and get a plan.", "/console/posture"], ["See what an attacker could reach", "Map the effect of one break-in.", "/console/blast"], ["Rehearse an incident", "Run a timed team exercise.", "/console/ttx"]]],
  ["For experts", [["Detection rules", "View, test and export rules.", "/console/rules"], ["Dashboard", "All stages and figures at once.", "/console/metrics"], ["Registry studio", "Validate the catalogue and publish from it.", "/console/studio"]]],
] as const;

export default function Home() {
  return (
    <div className="max-w-4xl space-y-8">
      <header><h1 className="font-display text-3xl font-extrabold">What would you like to do?</h1><p className="mt-2 text-muted-foreground">New here? Begin with “See an example”.</p></header>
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
