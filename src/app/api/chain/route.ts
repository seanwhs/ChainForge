import { chainPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => chainPayload());
export const dynamic = "force-dynamic";
