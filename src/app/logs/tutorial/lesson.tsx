"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Lang = { label: string; run: string; files: { path: string; code: string }[] };
type Step = { title: string; text: string; check: string };

export function Lesson({ langs, steps }: { langs: Lang[]; steps: Step[] }) {
  const [l, setL] = useState(0);
  const lang = langs[l];
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">Your language:</span>
        {langs.map((x, i) => <Button key={x.label} size="sm" variant={i === l ? "default" : "outline"} aria-pressed={i === l} onClick={() => setL(i)}>{x.label}</Button>)}
      </div>
      {steps.map((s, i) => {
        const f = lang.files[i];
        const name = f.path.split("/").pop()!;
        return (
          <section key={s.title} className="space-y-3">
            <h2 className="font-display text-2xl font-bold">{i + 1}. {s.title}</h2>
            <p>{s.text}</p>
            <pre className="overflow-x-auto rounded-lg border bg-card p-3 text-xs">{f.code}</pre>
            <p className="text-sm">Run it: <code>{lang.run.replaceAll("FILE", name)}</code> <a href={f.path} download className="text-primary underline">Download {name}</a></p>
            <p className="border-l-4 border-primary pl-3 text-sm"><b>Check:</b> {s.check}</p>
          </section>
        );
      })}
    </div>
  );
}
