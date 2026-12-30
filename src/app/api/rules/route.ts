import { rulesBundle } from "@/lib/service";
import { rulePublic } from "@/lib/engine/rules";
import { withUser } from "@/lib/api-helpers";
export const GET = withUser(() => {
  const { rules, summary } = rulesBundle();
  return { summary, rules: rules.map(rulePublic) };
});
export const dynamic = "force-dynamic";
