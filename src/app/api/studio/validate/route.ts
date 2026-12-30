import { studioValidate } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const POST = withUser(async (user, req) => studioValidate(user, await readJson(req)));
export const dynamic = "force-dynamic";
