import { postureAnswer } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const POST = withUser(async (user, req) => postureAnswer(user, await readJson(req)));
export const dynamic = "force-dynamic";
