import Link from "next/link";
import { PublicPage, H } from "@/components/public";
import { glossaryPayload } from "@/lib/service";

function stageLink(ref: string): { href: string; label: string } | null {
  const m = /^STAGE-(\d{2})$/.exec(ref);
  if (m) return { href: "/console/metrics", label: `Stage ${parseInt(m[1], 10)}` };
  return null;
}

export default function GlossaryPage() {
  const { glossary, references, omissions, publications } = glossaryPayload() as unknown as {
    glossary: Array<{ term: string; definition: string; related?: string[] }>;
    references: Array<{ id: string; title: string; url: string; publisher: string; version?: string; note?: string }>;
    omissions: Array<{ id: string; title: string; description: string; reason?: string }>;
    publications: {
      book?: { title: string; chapters?: unknown[] };
      workbook?: Record<string, unknown>;
      tutorials?: unknown[];
      training?: { workshop?: { title?: string; sessions?: string[] } };
    };
  };

  return (
    <PublicPage
      title="Glossary, references and scope"
      intro="Every term the console uses, the external standards it points at, and — just as important — what the registry deliberately does not claim."
    >
      <section>
        <H>Glossary</H>
        <p className="mb-4 text-muted-foreground">Definitions are taken verbatim from the canonical registry, so the console and this page always agree.</p>
        <dl className="space-y-3">
          {glossary.map((g) => (
            <div key={g.term} className="rounded-lg border p-4">
              <dt className="font-bold">{g.term}</dt>
              <dd className="mt-1 text-muted-foreground">{g.definition}</dd>
              {(g.related?.length ?? 0) > 0 && (
                <dd className="mt-2 flex flex-wrap gap-1.5">
                  {g.related!.map((r) => {
                    const link = stageLink(r);
                    return link
                      ? <Link key={r} href={link.href} className="mono rounded bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary underline">{link.label}</Link>
                      : <span key={r} className="mono rounded bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">{r}</span>;
                  })}
                </dd>
              )}
            </div>
          ))}
        </dl>
      </section>

      <section>
        <H>External references</H>
        <p className="mb-4 text-muted-foreground">Standards and guidance the registry’s controls are aligned to. Links go to the publishers.</p>
        <ul className="space-y-3">
          {references.map((r) => (
            <li key={r.id} className="border-l-4 border-primary pl-3">
              <a href={r.url} target="_blank" rel="noreferrer" className="font-semibold underline">{r.title}</a>
              <p className="text-sm text-muted-foreground">
                {r.publisher}{r.version ? ` · v${r.version}` : ""}{r.note ? ` — ${r.note}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <H>Companion publications</H>
        <dl className="space-y-3">
          {publications.book && (
            <div className="rounded-lg border p-4">
              <dt className="font-bold">Book</dt>
              <dd className="text-muted-foreground">
                “{publications.book.title}” — {(publications.book.chapters?.length ?? 0)} chapters. Browse the chapter map on the <Link className="underline text-primary" href="/console/labs">curriculum page</Link>.
              </dd>
            </div>
          )}
          {publications.workbook && (
            <div className="rounded-lg border p-4">
              <dt className="font-bold">Workbook</dt>
              <dd className="text-muted-foreground">
                {Object.entries(publications.workbook).map(([k, v]) => `${k}: ${(v as { title?: string })?.title ?? ""}`).join(" · ") || "guided labs"}
              </dd>
            </div>
          )}
          {publications.tutorials && (
            <div className="rounded-lg border p-4">
              <dt className="font-bold">Tutorials</dt>
              <dd className="text-muted-foreground">{publications.tutorials.length} step-by-step tutorials, listed on the <Link className="underline text-primary" href="/console/labs">curriculum page</Link>.</dd>
            </div>
          )}
          {publications.training?.workshop && (
            <div className="rounded-lg border p-4">
              <dt className="font-bold">Instructor-led workshop</dt>
              <dd className="text-muted-foreground">{publications.training.workshop.title}</dd>
            </div>
          )}
        </dl>
      </section>

      <section>
        <H>Documented omissions</H>
        <p className="mb-4 text-muted-foreground">The registry is explicit about what it leaves out. These are recorded so nobody mistakes scope for coverage.</p>
        <ul className="space-y-3">
          {omissions.map((o) => (
            <li key={o.id} className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-4">
              <b>{o.title ?? o.id}</b>
              <p className="mt-1 text-muted-foreground">{o.description}</p>
              {o.reason && <p className="mt-1 text-sm"><b>Why:</b> {o.reason}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <H>Licence</H>
        <p>Code is MIT. The registry text (stages, controls, threats, glossary, reference notes) is CC BY-SA 4.0 — share adaptations under the same licence and credit the source.</p>
      </section>
    </PublicPage>
  );
}
