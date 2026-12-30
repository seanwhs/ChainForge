import { verification } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => verification());
export const dynamic = "force-dynamic";
