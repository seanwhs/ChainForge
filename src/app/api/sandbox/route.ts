import { sandboxPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => sandboxPayload());
export const dynamic = "force-dynamic";
