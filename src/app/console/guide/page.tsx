import Link from "next/link";
import { GuideBody } from "@/components/guide-panel";
import { GUIDES } from "@/lib/guide";

const FIRST_RUN = [
  "Open Dashboard and see what needs attention.",
  "In Control posture, load the demo client and change a few answers.",
  "In Detection factory, run the CI gate and open one rule.",
  "In Blast radius, pick an entry point and apply a control.",
  "In Tabletop, start a short practice session and record one decision.",
];

const TERMS = [
  ["The chain", "The twelve attack stages in the strip at the top. Every module refers to them. Hover a stage for detail."],
  ["Registry", "The single set of stages, controls, detections and assets that all modules read."],
  ["Synthetic telemetry", "Made-up test events. A passing result does not prove a rule works in your environment."],
  ["Demo mode", "Running without sign-in keys, under one shared demo user. Do not enter real client data."],
  ["Saved data", "Without a database connected, your work is held temporarily and can disappear."],
];

export default function GuidePage() {
  return (
    <div className="max-w-4xl space-y-8">
      <header>
        <h1 className="font-display text-3xl font-extrabold">How to use Greymatter Chain Forge</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Greymatter Chain Forge helps security teams test detections, assess controls, trace attacker reach and rehearse AI incidents. Scores are aids to judgement, not calibrated risk.
        </p>
      </header>
      <section>
        <h2 className="font-display text-xl font-bold">Your first 15 minutes</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{FIRST_RUN.map((s) => <li key={s}>{s}</li>)}</ol>
      </section>
      {GUIDES.map((g) => (
        <section key={g.href} className="border-t pt-5">
          <h2 className="font-display mb-3 text-xl font-bold"><Link href={g.href} className="hover:text-primary">{g.name}</Link></h2>
          <GuideBody g={g} />
        </section>
      ))}
      <section className="border-t pt-5 text-sm">
        <h2 className="font-display text-xl font-bold">Where the sample data comes from</h2>
        <p className="mt-2 text-muted-foreground">This app is a TypeScript rebuild of an earlier Greymatter Chain Forge demo written in Python, and reuses its data files. The registry (enterprise-defense.json) lists stages, controls, detections and exercises. The event log (soc-lab.json) holds synthetic attack and normal activity used to test the rules. lists.json holds example allow-lists, and three example inventories feed Blast radius.</p>
      </section>
      <section className="border-t pt-5">
        <h2 className="font-display text-xl font-bold">Words used here</h2>
        <dl className="mt-2 space-y-2 text-sm">
          {TERMS.map(([k, v]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
