import { postureDemo } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const POST = withUser((user) => postureDemo(user));
export const dynamic = "force-dynamic";
