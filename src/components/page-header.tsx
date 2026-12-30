import { Badge } from "@/components/ui/badge";

export function PageHeader({ eyebrow, title, lede, actions }: {
  eyebrow: string;
  title: React.ReactNode;
  lede?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="max-w-3xl">
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight md:text-3xl">{title}</h1>
        {lede && <p className="mt-1.5 text-sm text-muted-foreground">{lede}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "ok" | "bad" | "warn" | "info" }) {
  const color = tone === "ok" ? "text-primary" : tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-500" : tone === "info" ? "text-sky-400" : "";
  return (
    <div className="rounded-lg border bg-card/60 px-3 py-2.5">
      <div className={`mono text-xl font-semibold leading-none tabular-nums ${color}`}>{value}</div>
      <div className="eyebrow mt-1.5">{label}</div>
    </div>
  );
}

export { Badge };
