"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function Stepper({ titles, steps }: { titles: string[]; steps: React.ReactNode[] }) {
  const [i, setI] = useState(0);
  const go = (n: number) => { setI(n); window.scrollTo({ top: 0 }); };
  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap gap-2">
        {titles.map((t, n) => <li key={t}><Button size="sm" variant={n === i ? "default" : "outline"} aria-current={n === i ? "step" : undefined} onClick={() => go(n)}>{n + 1}. {t}</Button></li>)}
      </ol>
      <section><h2 className="font-display mb-4 text-2xl font-bold">Step {i + 1} of {titles.length}: {titles[i]}</h2>{steps[i]}</section>
      <div className="flex justify-between">
        <Button variant="outline" disabled={i === 0} onClick={() => go(i - 1)}>Back</Button>
        <Button disabled={i === titles.length - 1} onClick={() => go(i + 1)}>Next</Button>
      </div>
    </div>
  );
}
