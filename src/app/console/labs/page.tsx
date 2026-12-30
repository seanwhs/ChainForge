"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BookOpen, GraduationCap, FlaskConical, ClipboardCheck, Presentation } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, Stat } from "@/components/page-header";
import { useChain, useChainMeasure } from "@/components/console-shell";
import { api } from "@/lib/client";

interface StageRef { id: string; label: string }
interface Objective { id: string; competency: string; description: string; stages: StageRef[] }
interface Chapter { id: string; number: number; title: string; book: string; stages: StageRef[]; objectiveIds?: string[] }
interface Lab { id: string; number: number; title: string; description: string; difficulty: string; stages: StageRef[] }
interface Tutorial { id?: string; title?: string; description?: string; [k: string]: unknown }
interface Exercise { id: string; title: string; description: string; stages: StageRef[]; labIds?: string[] }
interface Training { workshop?: { title?: string; sessions?: string[] }; [k: string]: unknown }
interface Payload {
  objectives: Objective[];
  chapters: Chapter[];
  labs: Lab[];
  tutorials: Tutorial[];
  exercises: Exercise[];
  training: Training;
  workbook: Record<string, unknown>;
  stages: Array<{ id: string; n: number; label: string }>;
}

const DIFF_TONE: Record<string, string> = {
  beginner: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  intermediate: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  advanced: "bg-destructive/15 text-destructive",
};

function StageChips({ stages }: { stages: StageRef[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {stages.map((s) => <Badge key={s.id} variant="secondary" className="mono text-[10px]">{s.label}</Badge>)}
    </div>
  );
}

function stageFilter<T extends { stages: StageRef[] }>(items: T[], stage: string | null): T[] {
  if (!stage) return items;
  return items.filter((i) => i.stages.some((s) => s.id === stage));
}

export default function CurriculumPage() {
  const [data, setData] = useState<Payload | null>(null);
  const { selected, setSelected } = useChain();

  useEffect(() => {
    api<Payload>("/api/curriculum").then(setData).catch((e) => toast.error(e.message));
  }, []);

  // chain measure: curriculum depth per stage
  const measure = useMemo(() => {
    if (!data) return null;
    const counts: Record<string, number> = {};
    const bump = (refs: StageRef[]) => { for (const s of refs) counts[s.id] = (counts[s.id] ?? 0) + 1; };
    for (const c of data.chapters) bump(c.stages);
    for (const l of data.labs) bump(l.stages);
    for (const e of data.exercises) bump(e.stages);
    for (const o of data.objectives) bump(o.stages);
    const max = Math.max(1, ...Object.values(counts));
    const rows: Record<string, { state: "proven" | "partial" | "gap"; pct: number; detail: string }> = {};
    for (const s of data.stages) {
      const n = counts[s.id] ?? 0;
      const pct = Math.round((100 * n) / max);
      rows[s.id] = {
        state: n === 0 ? "gap" : pct >= 60 ? "proven" : "partial",
        pct,
        detail: `${n} curriculum items cover this stage (chapters, labs, exercises, objectives)`,
      };
    }
    return rows;
  }, [data]);
  useChainMeasure(measure);

  if (!data) return <p className="eyebrow p-8">loading — assembling the curriculum…</p>;

  const chapters = stageFilter(data.chapters, selected);
  const labs = stageFilter(data.labs, selected);
  const exercises = stageFilter(data.exercises, selected);
  const objectives = stageFilter(data.objectives, selected);
  const workshop = (data.training as Training)?.workshop;
  const difficulties = [...new Set(data.labs.map((l) => l.difficulty))];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="M8 · curriculum"
        title={<>Learn the chain, <span className="text-primary">stage by stage</span></>}
        lede="The registry ships a complete teaching programme: competencies, book chapters, hands-on labs, tutorials, knowledge checks and a two-day workshop agenda — all mapped to the twelve stages."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="competencies" value={data.objectives.length} tone="info" />
        <Stat label="book chapters" value={data.chapters.length} tone="info" />
        <Stat label="hands-on labs" value={data.labs.length} tone="ok" />
        <Stat label="tutorials" value={data.tutorials.length} tone="info" />
        <Stat label="knowledge checks" value={data.exercises.length} tone="warn" />
      </div>

      {selected && (
        <p className="rounded-md border border-primary bg-primary/10 px-3 py-2 text-sm">
          Filtered to <span className="mono">{selected}</span> — {data.stages.find((s) => s.id === selected)?.label}.{" "}
          <button className="underline" onClick={() => setSelected(null)}>clear</button>
        </p>
      )}

      <Tabs defaultValue="objectives">
        <TabsList className="flex-wrap">
          <TabsTrigger value="objectives"><GraduationCap className="mr-1 size-3.5" />Competencies</TabsTrigger>
          <TabsTrigger value="chapters"><BookOpen className="mr-1 size-3.5" />Chapters</TabsTrigger>
          <TabsTrigger value="labs"><FlaskConical className="mr-1 size-3.5" />Labs</TabsTrigger>
          <TabsTrigger value="tutorials">Tutorials</TabsTrigger>
          <TabsTrigger value="exercises"><ClipboardCheck className="mr-1 size-3.5" />Exercises</TabsTrigger>
          <TabsTrigger value="training"><Presentation className="mr-1 size-3.5" />Workshop</TabsTrigger>
        </TabsList>

        <TabsContent value="objectives" className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">Each competency is a skill you should be able to demonstrate after working through the material that covers it.</p>
          {objectives.map((o) => (
            <Card key={o.id}>
              <CardHeader className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-xs text-primary">{o.id}</span>
                  <CardTitle className="font-display text-base">{o.competency}</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-muted-foreground">{o.description}</p>
                <StageChips stages={o.stages} />
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="chapters" className="mt-4">
          <CardDescription className="mb-3">Chapters of “{data.chapters[0]?.book ?? "the book"}”. Each chapter maps to stages and competencies.</CardDescription>
          <div className="grid gap-3 md:grid-cols-2">
            {chapters.map((c) => (
              <Card key={c.id}>
                <CardHeader className="pb-1">
                  <div className="flex items-center gap-2">
                    <span className="mono rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">Ch {c.number}</span>
                    <CardTitle className="font-display text-sm">{c.title}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent><StageChips stages={c.stages} /></CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="labs" className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
            {difficulties.map((d) => (
              <span key={d} className={`mono rounded px-2 py-0.5 ${DIFF_TONE[d] ?? ""}`}>{d}</span>
            ))}
            <span>labs are keyed to workbook files in the source book.</span>
          </div>
          {labs.map((l) => (
            <Card key={l.id}>
              <CardHeader className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-xs text-primary">{l.id}</span>
                  <CardTitle className="font-display text-base">{l.title}</CardTitle>
                  <Badge className={`mono text-[10px] ${DIFF_TONE[l.difficulty] ?? ""}`}>{l.difficulty}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-muted-foreground">{l.description}</p>
                <StageChips stages={l.stages} />
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="tutorials" className="mt-4">
          <div className="grid gap-3 md:grid-cols-2">
            {data.tutorials.map((t, i) => (
              <Card key={(t.id as string) ?? i}>
                <CardHeader className="pb-1">
                  <CardTitle className="font-display text-sm">{(t.title as string) ?? (t.id as string) ?? `Tutorial ${i + 1}`}</CardTitle>
                </CardHeader>
                <CardContent>
                  {(t.description as string) && <p className="text-sm text-muted-foreground">{t.description as string}</p>}
                  <div className="mt-2"><StageChips stages={((t.stageIds as string[]) ?? []).map((id) => ({ id, label: id }))} /></div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="exercises" className="mt-4 space-y-3">
          {exercises.map((e) => (
            <Card key={e.id}>
              <CardHeader className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mono text-xs text-primary">{e.id}</span>
                  <CardTitle className="font-display text-base">{e.title}</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-muted-foreground">{e.description}</p>
                <StageChips stages={e.stages} />
                {(e.labIds?.length ?? 0) > 0 && (
                  <p className="mono text-xs text-muted-foreground">covers labs: {e.labIds?.join(", ")}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="training" className="mt-4 space-y-4">
          {workshop && (
            <Card>
              <CardHeader>
                <CardTitle className="font-display">{workshop.title}</CardTitle>
                <CardDescription>Instructor-led agenda mapped to chapters, stages and labs.</CardDescription>
              </CardHeader>
              <CardContent>
                <ol className="space-y-2">
                  {((workshop.sessions as string[]) ?? []).map((s, i) => (
                    <li key={i} className="border-l-2 border-primary pl-3 text-sm">{s}</li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}
          <p className="text-sm text-muted-foreground">Pair the workshop with the <Link className="underline text-primary" href="/console/ttx">tabletop exercise</Link> as the capstone session.</p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
