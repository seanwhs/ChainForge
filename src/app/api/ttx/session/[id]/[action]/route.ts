import { ttxAction } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const POST = withUser(async (user, req, params) => {
  const body = await readJson(req);
  return ttxAction(user, params.id, params.action, body);
});
export const dynamic = "force-dynamic";
