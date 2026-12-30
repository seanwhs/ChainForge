import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "@/db/schema";

/**
 * Neon serverless driver (HTTP) + Drizzle ORM.
 * Set DATABASE_URL to your Neon connection string.
 */
function createDb(): ReturnType<typeof drizzle> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  const sql = neon(url);
  return drizzle(sql, { schema });
}

type Db = ReturnType<typeof drizzle>;

const globalForDb = globalThis as unknown as { __chainforgeDb?: Db };

export function db(): Db {
  if (!globalForDb.__chainforgeDb) {
    globalForDb.__chainforgeDb = createDb();
  }
  const d = globalForDb.__chainforgeDb;
  if (!d) throw new Error("DATABASE_URL is not configured");
  return d;
}

/** True only when DATABASE_URL is a real Postgres/Neon connection string. */
export function hasDb(): boolean {
  const url = process.env.DATABASE_URL ?? "";
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}
