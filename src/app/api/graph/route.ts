import { graphPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => graphPayload());
export const dynamic = "force-dynamic";
