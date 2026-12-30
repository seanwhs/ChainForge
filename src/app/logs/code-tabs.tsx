"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

const WALK: Record<string, string[]> = {
  JavaScript: ["REQUIRED lists the fields each log type must have.", "logEvent checks them, adds the time and type, and appends one line to events.jsonl.", "JSON.stringify handles quoting; a null identity is kept as null.", "The last four calls replay the demo attack. Move such calls to where your code really does these things."],
  Python: ["REQUIRED is a set of field names per log type.", "log_event raises an error if one is missing, so mistakes show up early.", "json.dumps turns None into null and False into false.", "The four calls at the bottom replay the demo attack."],
  Java: ["REQUIRED maps each log type to its field names.", "logEvent takes name and value pairs, checks them and builds one JSON line.", "The json method quotes text safely; synchronized stops threads mixing lines.", "main replays the demo attack."],
  "C++": ["logEvent checks that each required field name appears in the record text.", "q quotes and escapes text values.", "It adds a UTC time and type, then appends one line.", "main replays the demo attack. Add a lock if several threads log."],
};

export function CodeTabs({ files }: { files: { label: string; name: string; code: string; folder?: string }[] }) {
  const [i, setI] = useState(0);
  const [note, setNote] = useState("");
  const f = files[i];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {files.map((x, n) => <Button key={x.name} size="sm" variant={n === i ? "default" : "outline"} aria-pressed={n === i} onClick={() => { setI(n); setNote(""); }}>{x.label}</Button>)}
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm">{WALK[f.label]?.map((w) => <li key={w}>{w}</li>)}</ol>
      <pre className="overflow-x-auto rounded-lg border bg-card p-3 text-xs">{f.code}</pre>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(f.code).then(() => setNote("Copied"), () => setNote("Copy failed. Select the text instead."))}>Copy</Button>
        <a href={`/${f.folder ?? "loggers"}/${f.name}`} download className="text-primary underline">Download {f.name}</a>
        <span role="status">{note}</span>
      </div>
    </div>
  );
}
