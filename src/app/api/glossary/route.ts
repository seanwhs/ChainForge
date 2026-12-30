import { glossaryPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => glossaryPayload());
export const dynamic = "force-dynamic";
