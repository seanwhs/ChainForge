/**
 * Board-report renderer — TS port of chainforge/report.py render conventions.
 * Produces paper-styled HTML, Markdown and CSV from a block list.
 * (PDF is produced by the browser's print dialog on the HTML preview.)
 */
export type Block =
  | { h2: string }
  | { p: string }
  | { table: { head: string[]; rows: unknown[][] } }
  | { list: string[] }
  | { pre: string }
  | { stats: Array<{ k: string; v: string; tone?: string }> }
  | { callout: string }
  | { kv: Array<[string, unknown]> };

export type Cell = string | number | { pill: string; tone: string } | { bar: number } | null | undefined;

const SEV_COLOR: Record<string, string> = {
  critical: "#a4243b", high: "#c25708", medium: "#8a6d00", low: "#3d6a4f",
  info: "#4a5568", unassessed: "#6b7280", ok: "#3d6a4f", bad: "#a4243b", warn: "#8a6d00",
};

function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function cellHtml(c: Cell): string {
  if (c && typeof c === "object") {
    if ("pill" in c) {
      const color = SEV_COLOR[c.tone] ?? SEV_COLOR.info;
      return `<span class="pill" style="color:${color};border-color:${color}">${esc(c.pill)}</span>`;
    }
    if ("bar" in c) {
      return `<span class="bar"><span style="width:${Math.max(0, Math.min(100, c.bar))}%"></span></span> <span class="mono">${Math.round(c.bar)}%</span>`;
    }
  }
  return esc(c);
}

function cellText(c: Cell): string {
  if (c && typeof c === "object") {
    if ("pill" in c) return c.pill;
    if ("bar" in c) return `${Math.round(c.bar)}%`;
  }
  return String(c ?? "");
}

export function renderHtml(title: string, subtitle: string, meta: string[], blocks: Block[]): string {
  const body = blocks.map((b) => {
    if ("h2" in b) return `<h2>${esc(b.h2)}</h2>`;
    if ("p" in b) return `<p>${esc(b.p)}</p>`;
    if ("pre" in b) return `<pre>${esc(b.pre)}</pre>`;
    if ("list" in b) return `<ul>${b.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
    if ("callout" in b) return `<div class="callout">${esc(b.callout)}</div>`;
    if ("stats" in b) {
      return `<div class="stats">${b.stats.map((s) =>
        `<div class="stat"><b style="color:${SEV_COLOR[s.tone ?? ""] ?? "inherit"}">${esc(s.v)}</b><span>${esc(s.k)}</span></div>`).join("")}</div>`;
    }
    if ("kv" in b) {
      return `<table class="kv">${b.kv.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${cellHtml(v as Cell)}</td></tr>`).join("")}</table>`;
    }
    if ("table" in b) {
      return `<table class="grid"><thead><tr>${b.table.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>` +
        b.table.rows.map((r) => `<tr>${r.map((c) => `<td>${cellHtml(c as Cell)}</td>`).join("")}</tr>`).join("") +
        `</tbody></table>`;
    }
    return "";
  }).join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
:root{--ink:#12161c;--paper:#f5f2ea;--rule:rgba(18,22,28,.16);--accent:#0f6d5f}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 Georgia,serif}
.wrap{max-width:900px;margin:0 auto;padding:44px 24px}
header{border-bottom:2px solid var(--ink);padding-bottom:16px;margin-bottom:22px}
h1{font-size:30px;margin:0;letter-spacing:-.02em}
.sub{margin:6px 0 0;color:#39414f;font-style:italic}
.meta{display:flex;flex-wrap:wrap;gap:18px;font:11px/1 ui-monospace,monospace;color:#6a7382;margin-top:12px;text-transform:uppercase;letter-spacing:.08em}
h2{font-size:19px;margin:26px 0 8px;padding-bottom:4px;border-bottom:1px solid var(--rule)}
p{margin:8px 0}
table{width:100%;border-collapse:collapse;margin:10px 0;font-size:13px}
th,td{border:1px solid var(--rule);padding:6px 8px;text-align:left;vertical-align:top}
th{font:600 11px/1.4 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.06em;color:#4a5568;background:rgba(18,22,28,.04)}
tr:nth-child(even) td{background:rgba(18,22,28,.025)}
.kv th{width:200px}
.pill{display:inline-block;border:1px solid;border-radius:999px;padding:1px 9px;font:11px/1.6 ui-monospace,monospace;letter-spacing:.03em}
.bar{display:inline-block;width:90px;height:8px;background:rgba(18,22,28,.12);border-radius:4px;overflow:hidden;vertical-align:middle}
.bar span{display:block;height:100%;background:var(--accent)}
.mono{font:12px ui-monospace,monospace}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:14px 0}
.stat{border:1px solid var(--rule);background:#fff;padding:10px 12px}
.stat b{display:block;font-size:22px;font-family:ui-monospace,monospace}
.stat span{font:10px/1.6 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.1em;color:#6a7382}
.callout{border-left:3px solid var(--accent);background:rgba(15,109,95,.06);padding:10px 14px;margin:12px 0;font-size:14px}
pre{background:#12161c;color:#e7eef4;padding:12px 14px;font:12px/1.5 ui-monospace,monospace;overflow:auto}
ul{margin:8px 0;padding-left:22px}
footer{margin-top:26px;padding-top:10px;border-top:1px solid var(--rule);font:11px ui-monospace,monospace;color:#6a7382}
@media print{body{background:#fff}}
</style></head><body><div class="wrap">
<header><h1>${esc(title)}</h1><p class="sub">${esc(subtitle)}</p>
<div class="meta">${meta.map((m) => `<span>${esc(m)}</span>`).join("")}</div></header>
${body}
<footer>Synthetic demonstration data · documented weighting models, not calibrated risk · ChainForge</footer>
</div></body></html>`;
}

export function renderMarkdown(title: string, subtitle: string, meta: string[], blocks: Block[]): string {
  const out: string[] = [`# ${title}`, "", `*${subtitle}*`, "", meta.map((m) => `\`${m}\``).join(" · "), ""];
  for (const b of blocks) {
    if ("h2" in b) out.push(`## ${b.h2}`, "");
    else if ("p" in b) out.push(b.p, "");
    else if ("list" in b) { out.push(...b.list.map((x) => `- ${x}`), ""); }
    else if ("callout" in b) out.push(`> ${b.callout}`, "");
    else if ("stats" in b) out.push(...b.stats.map((s) => `- **${s.k}:** ${s.v}`), "");
    else if ("kv" in b) out.push(...b.kv.map(([k, v]) => `- **${k}:** ${cellText(v as Cell)}`), "");
    else if ("table" in b) {
      out.push(`| ${b.table.head.join(" | ")} |`);
      out.push(`| ${b.table.head.map(() => "---").join(" | ")} |`);
      for (const r of b.table.rows) out.push(`| ${r.map((c) => cellText(c as Cell)).join(" | ")} |`);
      out.push("");
    }
  }
  return out.join("\n");
}

export function renderCsv(blocks: Block[]): string {
  const sections: string[] = [];
  for (const b of blocks) {
    if (!("table" in b) || !b.table.rows.length) continue;
    const lines = [`# ${b.table.head.join(",")}`];
    for (const r of b.table.rows) {
      lines.push(r.map((c) => {
        const s = cellText(c as Cell);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(","));
    }
    sections.push(lines.join("\n"));
  }
  return sections.join("\n\n") + "\n";
}
