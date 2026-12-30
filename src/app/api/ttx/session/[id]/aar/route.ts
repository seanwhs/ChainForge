import { ttxAar } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const POST = withUser((user, _req, params) => ttxAar(user, params.id));
export const dynamic = "force-dynamic";
