import { postureList, postureCreate } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const GET = withUser((user) => postureList(user));
export const POST = withUser(async (user, req) => postureCreate(user, await readJson(req)));
export const dynamic = "force-dynamic";
