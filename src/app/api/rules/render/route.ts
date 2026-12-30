import { ruleRender } from "@/lib/service";
import { withUser, q } from "@/lib/api-helpers";
import { NextResponse } from "next/server";
export const GET = withUser((_, req) => {
  const rule = q(req, "rule");
  const result = ruleRender(rule, "sigma");
  if (!result) return NextResponse.json({ error: "rule not found", rule }, { status: 404 });
  return result;
});
export const dynamic = "force-dynamic";
