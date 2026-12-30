import { health } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => health());
export const dynamic = "force-dynamic";
