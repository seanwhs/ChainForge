import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

const MODULES = [
  { id: "M1", href: "/console/rules", title: "Detection factory", desc: "Every registry detection parsed to a predicate AST, rendered as Sigma / SPL / ES|QL / KQL, then proved against 457 deterministic synthetic events." },
  { id: "M2", href: "/console/posture", title: "Control posture", desc: "Weighted questionnaire over 57 controls → score, per-stage credit, four-phase remediation plan and a board-ready report." },
  { id: "M3", href: "/console/blast", title: "Blast radius", desc: "Import C4 / terraform / MCP manifests → reachability and ranked isolation ROI per control." },
  { id: "M4", href: "/console/ttx", title: "Tabletop", desc: "5 waves / 12 injects on a clock → decision log → after-action report." },
  { id: "M5", href: "/console/studio", title: "Registry studio", desc: "Integrity checks + portal / deck / quiz bank / traceability / OpenAPI generation." },
];

export default function Landing() {
  return (
    <main className="relative mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_40%_at_50%_0%,oklch(0.35_0.08_165/0.25),transparent),radial-gradient(40%_30%_at_80%_100%,oklch(0.3_0.08_260/0.2),transparent)]" />
      <div className="relative">
        <Badge variant="outline" className="mono mb-4">one registry · five deliverables</Badge>
        <h1 className="font-display text-5xl font-extrabold tracking-tight md:text-6xl">
          ChainForge <span className="text-primary">AI Defense Console</span>
        </h1>
        <p className="mt-4 max-w-2xl text-muted-foreground">
          Check your logs for signs of attack, find gaps in your defences and practise incidents. Built on the <span className="text-foreground">Chained AI &amp; Enterprise Defense</span> canonical
          registry — rebuilt as a full-stack Next.js 16 application with React 19, Clerk auth and Neon PostgreSQL.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button size="lg" asChild><Link href="/start">New here? Start here</Link></Button>
          <Button size="lg" variant="outline" asChild><Link href="/demo">See the explained demo</Link></Button>
          <Button size="lg" variant="outline" asChild><Link href="/logs">Get logs to upload</Link></Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/console">Open the console →</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/console/rules">Jump to the rule factory</Link>
          </Button>
        </div>

        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <Link key={m.id} href={m.href} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/50">
                <CardHeader>
                  <CardTitle className="font-display text-lg">
                    <span className="mono mr-2 text-primary">{m.id}</span>
                    {m.title}
                  </CardTitle>
                  <CardDescription className="text-sm leading-snug">{m.desc}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
          <Card className="h-full border-dashed">
            <CardHeader>
              <CardTitle className="font-display text-lg">Stack</CardTitle>
              <CardDescription className="mono text-xs leading-loose">
                next.js 16 · react 19 · clerk · neon postgres<br />drizzle orm · tailwind v4 · shadcn-ui
              </CardDescription>
            </CardHeader>
          </Card>
        </div>

        <Separator className="my-10" />
        <p className="text-xs text-muted-foreground">
          Synthetic everything — registry, telemetry, inventories and assessments are fabricated educational data.
          Scores are documented weighting models, not calibrated risk. Code MIT · registry prose CC BY-SA 4.0.
        </p>
      </div>
    </main>
  );
}
