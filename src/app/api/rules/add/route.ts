import { addRule } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const POST = withUser(async (_, req) => addRule(await readJson(req)));
export const dynamic = "force-dynamic";
