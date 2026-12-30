"use client";

/* Step-through diagram, inspired by the player on the DB internals reference site. */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SCENES, type Scene } from "./scenes";

const W = 140, H = 60;
const TONE = { active: "stroke-primary fill-primary/15", bad: "stroke-red-500 fill-red-500/15", good: "stroke-emerald-500 fill-emerald-500/15" };
const WORD = { active: "in use", bad: "at risk", good: "ok" };

export function DiagramPlayer({ id }: { id: keyof typeof SCENES }) {
  const scene: Scene = SCENES[id];
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = scene.frames.length - 1;
  const frame = scene.frames[i];
  const at = (key: string) => { const b = scene.boxes.find((x) => x.id === key)!; return { x: b.x + W / 2, y: b.y + H / 2 }; };

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => (i < last ? setI(i + 1) : setPlaying(false)), 3200);
    return () => clearTimeout(t);
  }, [playing, i, last]);

  const go = (n: number) => { setPlaying(false); setI(Math.max(0, Math.min(last, n))); };
  const from = frame.move && at(frame.move[0]);
  const to = frame.move && at(frame.move[1]);

  return (
    <figure className="mx-auto max-w-lg space-y-3 rounded-2xl border bg-card p-4" tabIndex={0} aria-label={scene.title}
      onKeyDown={(e) => { if (e.key === "ArrowRight") go(i + 1); if (e.key === "ArrowLeft") go(i - 1); }}>
      <figcaption className="font-display text-lg font-bold">{scene.title}</figcaption>
      <svg viewBox="0 0 360 320" className="w-full" aria-hidden="true">
        {scene.links.map(([a, b]) => {
          const live = frame.move?.[0] === a && frame.move[1] === b;
          return <line key={a + b} x1={at(a).x} y1={at(a).y} x2={at(b).x} y2={at(b).y} className={live ? "stroke-primary" : "stroke-border"} strokeWidth={live ? 3 : 1.5} strokeDasharray={live ? undefined : "4 4"} />;
        })}
        {scene.boxes.map((b) => {
          const tone = frame.on[b.id];
          return (
            <g key={b.id} transform={`translate(${b.x} ${b.y})`}>
              <rect width={W} height={H} rx="10" className="fill-card" />
              <rect width={W} height={H} rx="10" strokeWidth={tone ? 2.5 : 1} className={`transition-all duration-500 ${tone ? TONE[tone] : "fill-transparent stroke-border"}`} />
              <text x={W / 2} y="26" textAnchor="middle" className="fill-foreground text-[13px] font-bold">{b.label}</text>
              <text x={W / 2} y="44" textAnchor="middle" className="fill-muted-foreground text-[11px]">{b.sub}</text>
            </g>
          );
        })}
        {from && to && frame.chip && (
          <g key={i} className="chip" style={{ "--x0": `${from.x}px`, "--y0": `${from.y}px`, "--x1": `${(from.x + to.x) / 2}px`, "--y1": `${(from.y + to.y) / 2}px` } as React.CSSProperties}>
            <rect x="-30" y="-11" width="60" height="22" rx="11" className="fill-primary" />
            <text y="4" textAnchor="middle" className="fill-primary-foreground text-[11px] font-bold">{frame.chip}</text>
          </g>
        )}
      </svg>
      <p aria-live="polite" className="min-h-20"><b className="text-primary">Step {i + 1} of {last + 1} · {frame.beat}.</b> {frame.text}
        <span className="sr-only"> {Object.entries(frame.on).map(([k, t]) => `${scene.boxes.find((b) => b.id === k)!.label}: ${WORD[t]}`).join(", ")}</span></p>
      <input type="range" min={0} max={last} value={i} onChange={(e) => go(Number(e.target.value))} aria-label="Choose a step" className="w-full" />
      <div className="flex justify-center gap-2">
        <Button size="sm" variant="outline" onClick={() => go(i - 1)} disabled={i === 0}>Back</Button>
        <Button size="sm" onClick={() => { if (i === last) setI(0); setPlaying(!playing); }}>{playing ? "Pause" : i === last ? "Replay" : "Play"}</Button>
        <Button size="sm" variant="outline" onClick={() => go(i + 1)} disabled={i === last}>Next</Button>
      </div>
    </figure>
  );
}
