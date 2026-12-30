import { exportContentPack } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const POST = withUser((user) => exportContentPack(user));
export const dynamic = "force-dynamic";
