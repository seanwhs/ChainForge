import { withUser, readJson } from "@/lib/api-helpers";
import { analyseEvents, parseRecords, ruleFields, type UploadRule } from "@/lib/engine/upload";
import { blastImport, events, lists, rulesBundle } from "@/lib/service";

export const dynamic = "force-dynamic";
const rules = () => rulesBundle().rules as unknown as UploadRule[];

export const GET = withUser(() => {
  const sources: Record<string, string[]> = {};
  for (const r of rules()) for (const s of r.sources) sources[s] = [...new Set([...(sources[s] ?? []), ...ruleFields(r)])];
  return { sources, sample: events() };
});

export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  const name = String(body.name ?? "upload.json");
  let data: ReturnType<typeof parseRecords>;
  let userLists: Record<string, string[]> = {};
  try {
    data = parseRecords(name, String(body.text ?? ""));
    if (body.lists) userLists = JSON.parse(String(body.lists));
  } catch (e) {
    return { error: `Could not read the file: ${(e as Error).message}` };
  }
  if (!Array.isArray(data)) {
    const result = await blastImport(user, { raw: data, name });
    return "error" in result ? result : { kind: "inventory", inventory: result.inventory, analysis: result.analysis };
  }
  if (!data.length || data.length > 20000 || data.some((r) => !r || typeof r !== "object"))
    return { error: "Provide between 1 and 20,000 records, each an object or CSV row." };
  const names = Object.fromEntries(String(body.renames ?? "").split("\n").map((l) => l.split("=").map((x) => x.trim())).filter((p) => p.length === 2 && p[0] && p[1]));
  if (Object.keys(names).length)
    data = data.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [names[k] ?? k, v])));
  return { kind: "events", ...analyseEvents(data, rules(), lists(), userLists, String(body.eventType ?? "")) };
});
