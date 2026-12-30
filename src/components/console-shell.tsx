"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { toast } from "sonner";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarProvider, SidebarTrigger,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ThemeToggle } from "@/components/theme";
import { GuidePanel } from "@/components/guide-panel";
import { GUIDES } from "@/lib/guide";
import { api, type ChainMeasureRow, type ChainStage } from "@/lib/client";

const NAV = [
  ["Learn", [["/console", "Home"], ["/start", "Start here"], ["/demo", "Example attack"], ["/console/labs", "Curriculum"], ["/glossary", "Glossary"], ["/console/guide", "How to use"]]],
  ["Check your files", [["/logs", "Get logs"], ["/logs/tutorial", "Logger tutorial"], ["/agents", "Agentic workflows"], ["/diagrams", "Diagrams"], ["/console/analyze", "Check a file"]]],
  ["Plan and practise", [["/console/posture", "Missing protections"], ["/console/blast", "Attacker reach"], ["/console/resilience", "Failure simulations"], ["/console/ttx", "Incident exercise"], ["/console/investigations", "SOC cases"]]],
  ["For experts", [["/console/rules", "Detection rules"], ["/console/sandbox", "Rule sandbox"], ["/console/threats", "Threat atlas"], ["/console/graph", "Defense graph"], ["/console/metrics", "Dashboard"], ["/console/studio", "Registry studio"]]],
] as const;
const CHAIN_PAGES = [
  "/console/metrics", "/console/rules", "/console/posture", "/console/blast",
  "/console/threats", "/console/graph", "/console/labs", "/console/investigations", "/console/resilience", "/console/sandbox",
];

interface ChainContextValue {
  stages: ChainStage[];
  measure: Record<string, ChainMeasureRow> | null;
  setMeasure: (m: Record<string, ChainMeasureRow> | null) => void;
  selected: string | null;
  setSelected: (id: string | null) => void;
  clerkEnabled: boolean;
}

const ChainContext = createContext<ChainContextValue>({
  stages: [], measure: null, setMeasure: () => {}, selected: null, setSelected: () => {}, clerkEnabled: false,
});

export const useChain = () => useContext(ChainContext);

export function useChainMeasure(measure: Record<string, ChainMeasureRow> | null | undefined) {
  const { setMeasure } = useChain();
  useEffect(() => {
    setMeasure(measure ?? null);
    return () => setMeasure(null);
  }, [measure, setMeasure]);
}

function ChainDock({ measure, selected, onSelect, stages }: {
  measure: Record<string, ChainMeasureRow> | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  stages: ChainStage[];
}) {
  const caption = selected ? `filter: ${stages.find((s) => s.id === selected)?.label ?? selected}` : "the one measure that appears in every module";
  return (
    <div className="border-b bg-sidebar/50 px-4 py-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="eyebrow">the chain</span>
        <span className="mono text-[11px] text-muted-foreground truncate">{caption}</span>
      </div>
      <div className="mt-2 grid grid-cols-6 gap-1.5 md:grid-cols-12">
        {stages.map((s) => {
          const m = measure?.[s.id];
          const state = m?.state ?? "void";
          const pct = m?.pct ?? 0;
          const tone = state === "proven" ? "bg-primary" : state === "partial" ? "bg-amber-500" : state === "reached" || state === "gap" ? "bg-destructive" : "bg-transparent";
          return (
            <Tooltip key={s.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onSelect(selected === s.id ? null : s.id)}
                  className={`rounded-md border px-1.5 py-1.5 text-left transition-opacity hover:border-primary/60 ${selected === s.id ? "border-primary bg-primary/10" : "border-border"} ${selected && selected !== s.id ? "opacity-40" : ""}`}
                >
                  <div className="mono text-[10px] leading-none text-muted-foreground">{String(s.n).padStart(2, "0")}</div>
                  <div className="mt-1 truncate text-[11px] leading-tight" title={s.label}>{s.label}</div>
                  <Progress value={pct} className="mt-1.5 h-[3px] bg-muted/60" indicatorClassName={tone} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-56 text-xs">
                <span className="mono text-primary">{s.id}</span> · {s.failure_category || "stage"}<br />
                {m?.detail ?? `${s.controls} controls · ${s.detections} detections · ${s.telemetry} telemetry types`}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}

function StatusTags() {
  const [tags, setTags] = useState<string[] | null>(null);
  useEffect(() => {
    api<{ rules: { proven: number; total: number }; registry: { counts: Record<string, number> } }>("/api/overview")
      .then((o) => setTags([
        `rules ${o.rules.proven}/${o.rules.total} proven`,
        `${o.registry.counts.assets ?? 0} assets`,
        "synthetic telemetry only",
      ]))
      .catch((e) => toast.error(`registry unread: ${e.message}`));
  }, []);
  if (!tags) return null;
  return (
    <div className="hidden items-center gap-1.5 lg:flex">
      {tags.map((t) => (
        <Badge key={t} variant="outline" className="mono text-[10px] font-normal">{t}</Badge>
      ))}
    </div>
  );
}

export function ConsoleShell({ children, clerkEnabled }: { children: React.ReactNode; clerkEnabled: boolean }) {
  const pathname = usePathname();
  const guide = GUIDES.find((g) => g.href === pathname);
  const [stages, setStages] = useState<ChainStage[]>([]);
  const [measure, setMeasure] = useState<Record<string, ChainMeasureRow> | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const [fromDemo, setFromDemo] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("from") !== "demo") return;
    setFromDemo(true);
    setSelected("STAGE-08");
  }, []);

  useEffect(() => {
    api<{ stages: ChainStage[] }>("/api/chain").then((c) => setStages(c.stages)).catch(() => {});
  }, []);

  return (
    <ChainContext.Provider value={{ stages, measure, setMeasure, selected, setSelected, clerkEnabled }}>
      <TooltipProvider>
      <SidebarProvider>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton size="lg" asChild>
                  <Link href="/">
                    <span className="font-display text-lg font-extrabold text-primary">GM</span>
                    <span className="flex flex-col leading-tight">
                      <span className="font-display font-bold">Greymatter</span>
                      <span className="text-[10px] text-muted-foreground">Chain Forge</span>
                    </span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarContent>
              {NAV.map(([group, links]) => (
                <SidebarGroup key={group}>
                  <SidebarGroupLabel>{group}</SidebarGroupLabel>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {links.map(([href, label]) => (
                        <SidebarMenuItem key={href}>
                          <SidebarMenuButton asChild isActive={pathname === href}>
                            <Link href={href} onClick={() => setSelected(null)}><span>{label}</span></Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              ))}
          </SidebarContent>
          <SidebarFooter>
            <div className="px-2 py-1 text-[10px] leading-relaxed text-muted-foreground">
              synthetic data only · not calibrated risk<br />code MIT · registry CC BY-SA 4.0
            </div>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur">
            <SidebarTrigger />
            
            <div className="ml-auto flex items-center gap-2">
              {pathname === "/console/metrics" && <StatusTags />}
<ThemeToggle />
              {!clerkEnabled && (
                <Badge variant="outline" className="mono text-[10px] text-amber-500">demo mode — set Clerk keys</Badge>
              )}
              {clerkEnabled && <UserButton />}
            </div>
          </header>
          {CHAIN_PAGES.includes(pathname) && <ChainDock stages={stages} measure={measure} selected={selected} onSelect={setSelected} />}
          <main className="flex-1 p-4 md:p-6">
              {pathname !== "/console" && pathname !== "/console/analyze" && pathname !== "/console/guide" && (
                <p className="mb-4 rounded-md border border-amber-500 px-3 py-2 text-sm">These pages start with built-in sample data, not yours. <Link href="/console/analyze" className="underline">Analyse your own files</Link></p>
              )}
              {fromDemo && pathname === "/console/metrics" && (
                <p role="status" className="mb-4 rounded-md border border-primary bg-primary/10 px-3 py-2 text-sm">You finished the demo. Stage 08 is selected above: that is where the unidentified caller got in. Rule DETECT-008 is the one that caught it. <Link href="/demo" className="underline">Replay the demo</Link> or <Link href="/logs" className="underline">make your own logs</Link>.</p>
              )}
              {guide && <GuidePanel key={guide.href} guide={guide} />}
              {children}
            </main>
        </SidebarInset>
      </SidebarProvider>
      </TooltipProvider>
    </ChainContext.Provider>
  );
}
