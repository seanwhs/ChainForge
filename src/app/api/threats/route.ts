import { threatsPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => threatsPayload());
export const dynamic = "force-dynamic";
