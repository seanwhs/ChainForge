import { blastInventoryRows } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => ({ inventories: blastInventoryRows() }));
export const dynamic = "force-dynamic";
