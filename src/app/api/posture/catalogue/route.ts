import { postureCatalogue } from "@/lib/service";
import { withUser, q } from "@/lib/api-helpers";
export const GET = withUser((_, req) => postureCatalogue(q(req, "scope", "all")));
export const dynamic = "force-dynamic";
