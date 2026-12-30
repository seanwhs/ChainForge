import { sandboxEvaluate } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";

export const POST = withUser(async (_user, req) => {
  const body = await readJson(req);
  const event = (body["event"] ?? body) as Record<string, unknown>;
  return sandboxEvaluate(event);
});
export const dynamic = "force-dynamic";
