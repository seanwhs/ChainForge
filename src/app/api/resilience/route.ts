import { resiliencePayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => resiliencePayload());
export const dynamic = "force-dynamic";
