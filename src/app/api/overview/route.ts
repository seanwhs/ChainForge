import { overview } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(async (user) => overview(user));
export const dynamic = "force-dynamic";
