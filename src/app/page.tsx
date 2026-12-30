/* Hero layout adapted from leoMirandaa/shadcn-landing-page (MIT, © 2024 Leopoldo Miranda). */
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme";

const PATHS = [
  ["New to security", "Learn what a log and a rule are by following one attack from start to finish.", "/demo", "Watch the story"],
  ["Working in security", "Check an export of your own logs and download a report of what to investigate.", "/console/analyze", "Check my logs"],
  ["Expert", "Work with rule dialects, control scores, attack reach and incident exercises.", "/console/metrics", "Open the dashboard"],
];
const STEPS = [["Get logs", "Make practice logs, or export your own.", "/logs"], ["Check them", "Rules look for signs of attack.", "/console/analyze"], ["Act", "Review matches, close gaps, practise the response.", "/console"]];
const FAQ = [
  ["Do I need to know how to code?", "No. You can learn with the built-in demo and practice logs. Preparing real logs may need help from whoever runs the system."],
  ["Does it protect my systems?", "No. It checks files you give it and helps you plan. It does not monitor or block anything."],
  ["Is the built-in data real?", "No. It is made up for learning."],
];

export default function Landing() {
  return (
    <main className="mx-auto max-w-6xl px-5">
      <nav className="flex items-center justify-between gap-3 py-4">
        <span className="font-display font-extrabold">Greymatter Chain Forge</span>
        <div className="flex items-center gap-3"><Link href="/start" className="text-sm underline">What is this?</Link><ThemeToggle /></div>
      </nav>

      <section className="grid items-center gap-10 py-12 md:py-20 lg:grid-cols-2">
        <div className="space-y-6">
          <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
            Spot the <span className="bg-gradient-to-r from-violet-600 to-fuchsia-500 bg-clip-text text-transparent">chain</span> before it reaches your data
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">Attacks on AI-powered systems happen in small steps. Greymatter Chain Forge helps you see those steps in your logs, find missing defences and practise what to do.</p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" asChild><Link href="/demo">Show me an example</Link></Button>
            <Button size="lg" variant="outline" asChild><Link href="/console">Start using it</Link></Button>
          </div>
        </div>
        <figure className="rounded-3xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/10 p-5">
          <ol className="space-y-3">
            {[["Unauthenticated ingress", "A caller connects to the AI tool server with no identity check."], ["Unchecked request", "They request database access over natural language."], ["Static credential leak", "The system issues a long-lived password."], ["Data exposure", "The caller queries the warehouse directly."], ["Attribution gap", "The logs record the query, but not the human or workload behind it."]].map(([a, b], i) => (
              <li key={a} className="rounded-xl border bg-card p-4 shadow-lg" style={{ marginLeft: `${i * 4}%` }}><b>{a}</b><p className="text-sm text-muted-foreground">{b}</p></li>
            ))}
          </ol>
          <figcaption className="mt-3 text-sm text-muted-foreground">A made-up example of an attack chain.</figcaption>
        </figure>
      </section>

      <section className="py-8">
        <h2 className="font-display mb-4 text-3xl font-bold">Choose where to begin</h2>
        <div className="grid gap-4 md:grid-cols-3">{PATHS.map(([t, d, h, cta]) => (
          <Card key={t}><CardHeader><CardTitle className="font-display text-xl">{t}</CardTitle></CardHeader>
            <CardContent className="space-y-4"><p className="text-muted-foreground">{d}</p><Button variant="secondary" asChild><Link href={h}>{cta}</Link></Button></CardContent></Card>
        ))}</div>
      </section>

      <section className="py-8">
        <h2 className="font-display mb-4 text-3xl font-bold">How it works</h2>
        <ol className="grid gap-4 md:grid-cols-3">{STEPS.map(([t, d, h], i) => (
          <li key={t} className="border-t-4 border-primary pt-3"><Link href={h} className="text-lg font-bold underline">{i + 1}. {t}</Link><p className="text-muted-foreground">{d}</p></li>
        ))}</ol>
      </section>

      <section className="max-w-2xl py-8">
        <h2 className="font-display mb-4 text-3xl font-bold">Common questions</h2>
        {FAQ.map(([q, a]) => <details key={q} className="border-b py-3"><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 text-muted-foreground">{a}</p></details>)}
      </section>
      <footer className="py-8 text-sm text-muted-foreground">Scores are learning aids, not measured risk. Code MIT, registry text CC BY-SA 4.0.</footer>
    </main>
  );
}
