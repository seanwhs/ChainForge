import { curriculumPayload } from "@/lib/service";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => curriculumPayload());
export const dynamic = "force-dynamic";
