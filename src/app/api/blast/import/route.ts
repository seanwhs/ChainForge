import { blastImport } from "@/lib/service";
import { withUser, readJson } from "@/lib/api-helpers";
export const POST = withUser(async (user, req) => blastImport(user, await readJson(req)));
export const dynamic = "force-dynamic";
