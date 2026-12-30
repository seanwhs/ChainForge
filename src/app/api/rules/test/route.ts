import { ciTest } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const POST = withUser(async (_, req) => {
  const body = await readJson(req);
  return ciTest(String(body["fail_on"] ?? "unproven"));
});
export const dynamic = "force-dynamic";
