import { postureReport } from "@/lib/service";
import { withUser, readJson, q } from "@/lib/api-helpers";
export const GET = withUser((user, req) => postureReport(user, q(req, "id")));
export const POST = withUser(async (user, req) => {
  const body = await readJson(req);
  return postureReport(user, String(body["id"] ?? ""));
});
export const dynamic = "force-dynamic";
