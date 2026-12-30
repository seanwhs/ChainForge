"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Rec = Record<string, unknown>;

export function Generator({ scenarios, records }: { scenarios: { n: number; name: string; text: string }[]; records: Rec[] }) {
  const [picked, setPicked] = useState<number[]>([4]);
  const [normal, setNormal] = useState(40);
  const scenario = (r: Rec) => Number(/^corr-s(\d+)-/.exec(String(r.correlation_id))?.[1] ?? 0);
  const out = [...records.filter((r) => !scenario(r)).slice(0, normal), ...records.filter((r) => picked.includes(scenario(r)))];

  function download(csv: boolean) {
    const keys = [...new Set(out.flatMap((r) => Object.keys(r)))];
    const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = csv ? [keys.join(","), ...out.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\n") : JSON.stringify(out, null, 1);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text]));
    a.download = `practice-logs.${csv ? "csv" : "json"}`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <fieldset><legend className="font-bold">Attack stories to hide in the file</legend>
        {scenarios.map((s) => (
          <label key={s.n} className="mt-2 flex gap-2">
            <input type="checkbox" checked={picked.includes(s.n)} onChange={() => setPicked(picked.includes(s.n) ? picked.filter((x) => x !== s.n) : [...picked, s.n])} />
            <span><b>{s.name}.</b> <span className="text-muted-foreground">{s.text}</span></span>
          </label>
        ))}
      </fieldset>
      <label className="block">Normal records mixed in: {normal}<input type="range" min={0} max={385} value={normal} onChange={(e) => setNormal(Number(e.target.value))} className="block w-full" /></label>
      <p>{out.length} records ready.</p>
      <div className="flex gap-2"><Button onClick={() => download(false)} disabled={!out.length}>Download JSON</Button><Button variant="outline" onClick={() => download(true)} disabled={!out.length}>Download CSV</Button></div>
    </div>
  );
}
