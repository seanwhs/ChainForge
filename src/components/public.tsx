import Link from "next/link";
import { ThemeToggle } from "@/components/theme";

const NAV = [["/", "Home"], ["/start", "Start here"], ["/demo", "Explained demo"], ["/logs", "Get logs"], ["/logs/tutorial", "Logger tutorial"], ["/agents", "Agentic workflows"], ["/diagrams", "Diagrams"], ["/glossary", "Glossary"], ["/console/analyze", "Analyse your files"], ["/console", "Console"]];

export function PublicPage({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl space-y-10 px-5 py-8 text-[15px] leading-relaxed">
      <nav className="flex flex-wrap gap-4 text-sm">{NAV.map(([h, t]) => <Link key={h} href={h} className="text-primary underline">{t}</Link>)}<ThemeToggle /></nav>
      <header><h1 className="font-display text-4xl font-extrabold">{title}</h1><p className="mt-3 text-muted-foreground">{intro}</p></header>
      {children}
    </main>
  );
}

export function H({ children }: { children: React.ReactNode }) {
  return <h2 className="font-display mb-3 text-2xl font-bold">{children}</h2>;
}

const STEPS = [["Your systems", "record what happens"], ["Log file", "one line per event"], ["Detection rules", "look for attack patterns"], ["Findings", "records that matched"], ["Report", "what to check next"]];

export function Flow() {
  return (
    <svg viewBox="0 0 320 380" className="mx-auto w-full max-w-sm" role="img" aria-label="Your systems write a log file, rules check it, matches become findings, and findings go into a report">
      {STEPS.map(([a, b], i) => (
        <g key={a} transform={`translate(20 ${i * 78})`}>
          <rect width="280" height="54" rx="10" className="fill-card stroke-primary" />
          <text x="140" y="23" textAnchor="middle" className="fill-foreground text-[15px] font-bold">{a}</text>
          <text x="140" y="42" textAnchor="middle" className="fill-muted-foreground text-[12px]">{b}</text>
          {i < STEPS.length - 1 && <path d="M140 56v18m-6-6 6 7 6-7" className="fill-none stroke-primary" strokeWidth="2" />}
        </g>
      ))}
    </svg>
  );
}
