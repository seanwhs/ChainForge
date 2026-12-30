import { investigationsPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => investigationsPayload());
export const dynamic = "force-dynamic";
