import { patchRule } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const POST = withUser(async (_, req) => patchRule(await readJson(req)));
export const dynamic = "force-dynamic";
