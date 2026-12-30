"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Guide } from "@/lib/guide";

export function GuideBody({ g }: { g: Guide }) {
  return (
    <div className="grid gap-5 text-sm leading-relaxed md:grid-cols-2">
      <dl className="space-y-3">
        {([["What it is", g.what], ["Why it matters", g.why], ["When to use it", g.when], ["Good to know", g.read]] as const).map(([k, v]) => (
          <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>
        ))}
      </dl>
      <div>
        <p className="font-semibold">How to use it</p>
        <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-muted-foreground">
          {g.how.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </div>
    </div>
  );
}

/** Open on a first visit; remembers per page once the user closes it. */
export function GuidePanel({ guide }: { guide: Guide }) {
  const key = `cf-guide:${guide.href}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { setOpen(localStorage.getItem(key) !== "closed"); } catch { setOpen(true); }
  }, [key]);
  const toggle = () => {
    setOpen(!open);
    try { localStorage.setItem(key, open ? "closed" : "open"); } catch {}
  };
  return (
    <section className="mb-5 rounded-lg border-l-4 border-primary bg-card/60">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full justify-between gap-3 px-4 py-3 text-left text-sm font-semibold">
        <span>How to use {guide.name}</span>
        <span className="text-primary">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="px-4 pb-4">
          <GuideBody g={guide} />
          <Link href="/console/guide" className="mt-3 inline-block text-sm text-primary underline">Read the full guide</Link>
        </div>
      )}
    </section>
  );
}
