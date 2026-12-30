import { registryPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => registryPayload());
export const dynamic = "force-dynamic";
