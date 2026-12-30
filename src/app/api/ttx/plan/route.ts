import { ttxList } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser((user) => ttxList(user));
export const dynamic = "force-dynamic";
