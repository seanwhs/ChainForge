import { ttxGet, ttxCreate } from "@/lib/service";
import { withUser, readJson, q } from "@/lib/api-helpers";
export const GET = withUser((user, req) => ttxGet(user, q(req, "id")));
export const POST = withUser(async (user, req) => ttxCreate(user, await readJson(req)));
export const dynamic = "force-dynamic";
