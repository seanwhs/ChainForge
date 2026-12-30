import { postureGet } from "@/lib/service";
import { withUser, q } from "@/lib/api-helpers";
export const GET = withUser((user, req) => postureGet(user, q(req, "id")));
export const dynamic = "force-dynamic";
