"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CodeTabs({ files }: { files: { label: string; name: string; code: string }[] }) {
  const [i, setI] = useState(0);
  const [note, setNote] = useState("");
  const f = files[i];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {files.map((x, n) => <Button key={x.name} size="sm" variant={n === i ? "default" : "outline"} aria-pressed={n === i} onClick={() => { setI(n); setNote(""); }}>{x.label}</Button>)}
      </div>
      <pre className="overflow-x-auto rounded-lg border bg-card p-3 text-xs">{f.code}</pre>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(f.code).then(() => setNote("Copied"), () => setNote("Copy failed. Select the text instead."))}>Copy</Button>
        <a href={`/loggers/${f.name}`} download className="text-primary underline">Download {f.name}</a>
        <span role="status">{note}</span>
      </div>
    </div>
  );
}
