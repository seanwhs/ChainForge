/** Shared helpers ported 1:1 from chainforge/util.py */

export const CRITICALITY_WEIGHT: Record<string, number> = {
  low: 1, medium: 2, high: 4, critical: 8,
};

export const ASSET_CLASS: Record<string, number> = {
  public: 1, internal: 2, confidential: 4, restricted: 6, "customer-pii": 8,
};

export const CRIT_FROM_CLASS: Record<string, string> = {
  public: "low", internal: "medium", confidential: "high",
  restricted: "critical", "customer-pii": "critical",
};

/** NFKD-fold, non-alnum -> '-', trim, lowercase, max 64 chars. */
export function slug(text: unknown): string {
  const s = String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return (s.slice(0, 64) || "item");
}

/** shorter variant used for inventory ids (max 48) */
export function slugname(text: unknown): string {
  return (
    String(text ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "inventory"
  );
}

/** UTC ISO-8601 seconds precision, e.g. 2026-12-30T08:45:00+00:00 */
export function now(): string {
  return new Date().toISOString().replace("Z", "+00:00").slice(0, 19) + "+00:00";
}

export function pct(num: number, den: number): number {
  return den ? Math.round((100 * num) / den * 10) / 10 : 0.0;
}

export function humanBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export function dedupeEdges(edges: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  const seen = new Set<string>();
  const out: Array<Record<string, unknown>> = [];
  for (const e of edges) {
    const id = String(e["id"]);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(e);
  }
  return out;
}

/** groupBy helper mirroring collections.defaultdict(list) usage */
export function groupBy<T>(items: T[], key: (t: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const it of items) {
    const k = key(it);
    (out[k] ??= []).push(it);
  }
  return out;
}

/** Python-style repr used inside rendered query text */
export function pyrepr(v: unknown): string {
  if (typeof v === "string") return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  if (typeof v === "boolean") return v ? "True" : "False";
  if (v === null || v === undefined) return "None";
  return String(v);
}

/** %g formatting with 6 significant digits (Python :.6g) */
export function g6(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(6)));
}

/** Python round(): banker's rounding (half to even). */
export function pyround(x: number, ndigits = 0): number {
  const factor = Math.pow(10, ndigits);
  const scaled = x * factor;
  const floor = Math.floor(scaled);
  const diff = scaled - floor;
  let nearest: number;
  if (diff > 0.5) nearest = floor + 1;
  else if (diff < 0.5) nearest = floor;
  else nearest = floor % 2 === 0 ? floor : floor + 1;
  const out = nearest / factor;
  // normalize -0 and float dust like Python repr
  return Object.is(out, -0) ? 0 : Number(out.toPrecision(15));
}
