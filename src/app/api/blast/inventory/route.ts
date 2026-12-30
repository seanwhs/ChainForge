import { blastInventory } from "@/lib/service";
import { withUser, q } from "@/lib/api-helpers";
export const GET = withUser((user, req) => blastInventory(q(req, "id", "case-study"), user));
export const dynamic = "force-dynamic";
