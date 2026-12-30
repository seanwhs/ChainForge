/**
 * Optional seed: creates the demo posture assessment and a starter TTX session
 * for a given user id. Requires DATABASE_URL (Neon Postgres).
 *   DATABASE_URL=postgres://... npx tsx db/seed.ts [userId]
 * (The console also self-seeds via "Load demo client" without a database.)
 */
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { postureAssessments, ttxSessions } from "../src/db/schema";
import * as PO from "../src/lib/engine/posture";
import * as TX from "../src/lib/engine/ttx";
import { Registry } from "../src/lib/engine/registry";
import registryDoc from "../src/data/enterprise-defense.json";

const url = process.env.DATABASE_URL;
if (!url || !(url.startsWith("postgres://") || url.startsWith("postgresql://"))) {
  console.error("Set DATABASE_URL to a Neon Postgres connection string first.");
  process.exit(2);
}
const userId = process.argv[2] ?? "demo-user";
const reg = new Registry(registryDoc as never, "bundled", "enterprise-defense");

const assessment = PO.newAssessment(reg, "Northlake Retail (demo)", "ChainForge demo", "all", "board");
let s = 7;
const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const states = ["absent", "partial", "implemented", "verified"];
for (const [cid, item] of Object.entries(assessment.items)) {
  const critical = (item.weight as number) >= 8;
  const pick = critical ? states[Math.floor(rnd() * 4)] : states[2 + Math.floor(rnd() * 2)] ?? "implemented";
  assessment.items[cid] = {
    ...item, answer: pick,
    evidence: pick === "absent" ? "" : `Screenshot + ticket (${cid})`,
    owner: pick === "absent" ? "" : "Platform security",
    target: pick === "absent" ? "Q2 follow-up" : "",
  };
}
const session = TX.createSession(reg, "Northlake Retail (demo)", "ChainForge demo", 120, ["CISO", "Platform lead", "SOC"]);
TX.patchSession(session, { action: "start", clock: 30 });
TX.revealInject(session, "TTX-001");
TX.addLog(session, { kind: "decision", text: "Revoke federation trust for the legacy portal pending re-validation.", owner: "CISO", injectId: "TTX-001" });

const db = drizzle(neon(url));
await db.insert(postureAssessments).values({ id: assessment.id, userId, doc: assessment as never })
  .onConflictDoNothing({ target: postureAssessments.id });
await db.insert(ttxSessions).values({ id: session.id, userId, doc: session as never })
  .onConflictDoNothing({ target: ttxSessions.id });
console.log(`seeded assessment ${assessment.id} + session ${session.id} for user ${userId}`);
