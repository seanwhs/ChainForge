import { exportsList } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser((user) => exportsList(user));
export const dynamic = "force-dynamic";
