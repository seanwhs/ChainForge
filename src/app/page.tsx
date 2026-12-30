/* Hero layout adapted from leoMirandaa/shadcn-landing-page (MIT, © 2024 Leopoldo Miranda). */
import Link from "next/link";
import {
  ShieldCheck, ShieldAlert, FlaskConical, GraduationCap, Network, ClipboardList,
  Search, Database, Puzzle, Route, BookOpen, ArrowRight, FileSearch,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme";
import { events, lists, registry, verification } from "@/lib/service";
import type { Dict } from "@/lib/engine/registry";

const PATHS = [
  ["New to security", "Learn what a log and a rule are by following one attack from start to finish.", "/demo", "Watch the story"],
  ["Working in security", "Check an export of your own logs and download a report of what to investigate.", "/console/analyze", "Check my logs"],
  ["Studying or teaching", "Twelve competencies, twenty labs and eight guided investigations map the whole subject.", "/console/labs", "Open the curriculum"],
  ["Expert", "Work with rule dialects, threat mappings, control scores, attack reach and incident exercises.", "/console/metrics", "Open the dashboard"],
];
const STEPS = [["Get logs", "Make practice logs, or export your own.", "/logs"], ["Check them", "Rules look for signs of attack.", "/console/analyze"], ["Act", "Review matches, close gaps, practise the response.", "/console"]];
const FAQ = [
  ["Do I need to know how to code?", "No. You can learn with the built-in demo and practice logs. Preparing real logs may need help from whoever runs the system."],
  ["Does it protect my systems?", "No. It checks files you give it and helps you plan. It does not monitor or block anything."],
  ["Is the built-in data real?", "No. It is made up for learning: one synthetic company, deterministic telemetry, and a registry that documents every assumption."],
  ["What frameworks does it map to?", "Controls carry notes against NIST SP 800-53/63B, 800-207, ISO/IEC 27001, MITRE ATT&CK-style tactics and OWASP materials; AI threats carry OWASP LLM Top 10 (2025) mappings. Mappings are pointers, not attestations."],
  ["Can I use it in a course?", "Yes. The curriculum page assembles competencies, chapters, labs and knowledge checks into a teachable sequence, and every dataset is synthetic and licensed for reuse."],
  ["Where do the numbers come from?", "Every score is a documented weighting model over the registry — provenance is shown on the dashboard before you quote anything."],
];

export default function Landing() {
  const reg = registry();
  const v = verification();
  const counts = reg.counts();
  const chain = reg.chainSummary().stages as Array<Dict & { id: string; n: number; label: string; risk: number; controls: number; detections: number }>;
  const attacks = events().filter((e) => String(e.correlation_id ?? "").startsWith("corr-s")).length;
  const aiThreats = counts.aiThreats ?? 0;
  const enterpriseThreats = counts.threats ?? 0;
  const proven = v.summary.proven;
  const totalRules = v.summary.rules;
  const frameworks = Object.keys(reg.frameworkIndex).length;
  const docCount = (key: string): number => ((reg.doc[key] as unknown[] | undefined)?.length ?? 0);
  const interrupts = (((reg.doc.graph as Dict | undefined)?.interrupts) as unknown[] | undefined)?.length ?? 0;
  const chapters = (((reg.doc.publications as Dict | undefined)?.book as Dict | undefined)?.chapters) as unknown[] | undefined;

  const MODULES: Array<[string, string, string, string, string, React.ComponentType<{ className?: string }>]> = [
    ["Analyse your files", "Upload a log export; every rule runs and each match is explained, with a downloadable report.", "/console/analyze", `${totalRules} rules`, "M5", FileSearch],
    ["Detection factory", "Sigma, Splunk, Elastic and Sentinel output from one rule definition, each proven against attack telemetry before you trust it.", "/console/rules", `${proven}/${totalRules} proven`, "M1", Puzzle],
    ["Rule sandbox", "Edit one synthetic event and watch every rule judge it clause by clause — the fastest way to learn the dialect.", "/console/sandbox", `${reg.telemetryEvents.length} log types`, "M11", FlaskConical],
    ["Control posture", "A weighted questionnaire over all controls that scores your state and drafts the remediation plan.", "/console/posture", `${reg.controls.length} controls`, "M2", ClipboardList],
    ["Blast radius", "Import a C4, terraform or MCP inventory and see what an attacker reaches from any entry point — and which control cuts the most.", "/console/blast", `${reg.components.length + reg.assets.length} case-study nodes`, "M3", Network],
    ["Threat atlas", `Every threat mapped to stages, controls and frameworks (${aiThreats} AI-specific, ${enterpriseThreats} enterprise).`, "/console/threats", `${aiThreats + enterpriseThreats} threats`, "M6", ShieldAlert],
    ["Defense graph", "The canonical attack path with 51 documented interrupts — see exactly where each control breaks the chain.", "/console/graph", `${interrupts} interrupts`, "M7", Route],
    ["Tabletop", "A facilitated five-wave incident exercise with timed injects, decision logging and an after-action report.", "/console/ttx", `${counts.ttxWaves} waves · ${counts.ttxInjects} injects`, "M4", ShieldCheck],
  ];

  return (
    <main className="mx-auto max-w-6xl px-5">
      <nav className="flex items-center justify-between gap-3 py-4">
        <span className="font-display font-extrabold">Greymatter Chain Forge</span>
        <div className="flex items-center gap-3">
          <Link href="/start" className="hidden text-sm underline md:inline">What is this?</Link>
          <Link href="/console/labs" className="hidden text-sm underline md:inline">Curriculum</Link>
          <Link href="/glossary" className="hidden text-sm underline md:inline">Glossary</Link>
          <ThemeToggle />
        </div>
      </nav>

      <section className="grid items-center gap-10 py-12 md:py-16 lg:grid-cols-2">
        <div className="space-y-6">
          <Badge variant="outline" className="mono text-[11px] font-normal">
            one canonical registry · {Object.values(counts).reduce((a, b) => a + b, 0)} modelled entities
          </Badge>
          <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
            Spot the <span className="bg-gradient-to-r from-violet-600 to-fuchsia-500 bg-clip-text text-transparent">chain</span> before it reaches your data
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            Attacks on AI-powered systems happen in small steps. Greymatter Chain Forge helps you see those steps in your logs, find missing defences and practise what to do — from one registry that drives every module.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" asChild><Link href="/demo">Show me an example</Link></Button>
            <Button size="lg" variant="outline" asChild><Link href="/console">Start using it</Link></Button>
          </div>
          <dl className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
            {[
              [String(reg.stages.length), "attack stages"],
              [String(reg.controls.length), "controls"],
              [String(totalRules), "detection rules"],
              [String(aiThreats + enterpriseThreats), "threats"],
              [String(events().length), "synthetic events"],
              [String(reg.telemetryEvents.length), "log types"],
              [String(docCount("socInvestigations")), "SOC investigations"],
              [String(frameworks), "frameworks mapped"],
            ].map(([n, l]) => (
              <div key={l} className="rounded-lg border bg-card/60 px-3 py-2">
                <dt className="font-display text-2xl font-extrabold text-primary">{n}</dt>
                <dd className="eyebrow">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
        <figure className="rounded-3xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/10 p-5">
          <ol className="space-y-3">
            {[["Unauthenticated ingress", "A caller connects to the AI tool server with no identity check."], ["Unchecked request", "They request database access over natural language."], ["Static credential leak", "The system issues a long-lived password."], ["Data exposure", "The caller queries the warehouse directly."], ["Attribution gap", "The logs record the query, but not the human or workload behind it."]].map(([a, b], i) => (
              <li key={a} className="rounded-xl border bg-card p-4 shadow-lg" style={{ marginLeft: `${i * 4}%` }}><b>{a}</b><p className="text-sm text-muted-foreground">{b}</p></li>
            ))}
          </ol>
          <figcaption className="mt-3 text-sm text-muted-foreground">A made-up example of an attack chain. The full twelve-stage version lives in the <Link className="underline" href="/console/graph">defense graph</Link>.</figcaption>
        </figure>
      </section>

      <section className="py-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-3xl font-bold">The twelve stages, as data</h2>
          <p className="text-sm text-muted-foreground">every module reads this same chain — click a stage to see it in the console</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {chain.map((s) => (
            <Link key={s.id} href="/console/graph" className="rounded-lg border bg-card p-3 transition-colors hover:border-primary">
              <div className="mono text-[10px] text-muted-foreground">{String(s.n).padStart(2, "0")} · risk {s.risk}</div>
              <div className="mt-1 line-clamp-2 text-xs font-semibold" title={s.label}>{s.label}</div>
              <div className="mt-2 flex gap-1 text-[10px] text-muted-foreground">
                <span>{s.controls} ctrls</span><span>·</span><span>{s.detections} det.</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="py-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-3xl font-bold">Eleven modules, one registry</h2>
          <p className="text-sm text-muted-foreground">nothing is duplicated: a control, threat or event is defined once and reused everywhere</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map(([title, desc, href, stat, mid, Icon]) => (
            <Link key={mid} href={href}>
              <Card className="h-full transition-colors hover:border-primary/60">
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 text-primary" />
                    <span className="mono text-[10px] text-muted-foreground">{mid}</span>
                  </div>
                  <CardTitle className="font-display text-base">{title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{desc}</p>
                  <Badge variant="outline" className="mono mt-3 text-[10px] font-normal">{stat}</Badge>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 py-8 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2"><GraduationCap className="size-5 text-primary" /><CardTitle className="font-display text-xl">A complete teaching programme</CardTitle></div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>The registry ships a whole curriculum, and the console renders it: <b className="text-foreground">{docCount("objectives")} competencies</b>, <b className="text-foreground">{chapters?.length ?? 0} book chapters</b>, <b className="text-foreground">{docCount("labs")} hands-on labs</b>, <b className="text-foreground">{docCount("exercises")} knowledge checks</b> and a two-day workshop agenda.</p>
            <p><b className="text-foreground">{docCount("socInvestigations")} guided SOC investigations</b> pose the questions a real analyst asks over the synthetic telemetry — with answers you reveal only after trying.</p>
            <Button variant="secondary" asChild><Link href="/console/labs">Open the curriculum <ArrowRight className="ml-1 size-4" /></Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2"><Database className="size-5 text-primary" /><CardTitle className="font-display text-xl">Proof, provenance and honesty</CardTitle></div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p><b className="text-foreground">{events().length} deterministic synthetic events</b> ({attacks} attack, the rest baseline) drive every proof run. The cross-check compares rules against {String(v.summary.crosscheck_total)} curated alerts: currently <b className="text-foreground">{String(v.summary.crosscheck_agreement)}/{String(v.summary.crosscheck_total)}</b> agree.</p>
            <p>Scores are documented weighting models over the sample registry — <b className="text-foreground">not calibrated risk</b> — and every dashboard states its provenance next to its numbers.</p>
            <Button variant="secondary" asChild><Link href="/console/metrics">See the provenance panel <ArrowRight className="ml-1 size-4" /></Link></Button>
          </CardContent>
        </Card>
      </section>

      <section className="py-8">
        <h2 className="font-display mb-4 text-3xl font-bold">Choose where to begin</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">{PATHS.map(([t, d, h, cta]) => (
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

      <section className="grid gap-3 py-8 sm:grid-cols-3">
        {([
          ["Reference lists", `${Object.keys(lists()).length} named allow/deny lists the rules assume you will populate`, Search],
          ["Reference library", `${docCount("references")} external standards the controls point at`, BookOpen],
          ["Report formats", "every module writes HTML, Markdown and CSV board-ready reports", FileSearch],
        ] as Array<[string, string, React.ComponentType<{ className?: string }>]>).map(([t, d, I]) => (
          <Card key={t}>
            <CardContent className="flex items-start gap-3 pt-6">
              <I className="mt-0.5 size-4 shrink-0 text-primary" />
              <div><b>{t}</b><p className="text-sm text-muted-foreground">{d}</p></div>
            </CardContent>
          </Card>
        ))}
      </section>

      <footer className="space-y-2 py-8 text-sm text-muted-foreground">
        <p>Scores are learning aids, not measured risk. Code MIT, registry text CC BY-SA 4.0.</p>
        <p className="flex flex-wrap gap-x-4">
          <Link className="underline" href="/glossary">Glossary &amp; scope</Link>
          <Link className="underline" href="/console/guide">How to use the console</Link>
          <Link className="underline" href="/api/health">API health</Link>
        </p>
      </footer>
    </main>
  );
}
