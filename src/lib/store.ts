/**
 * Persistence layer: Neon Postgres via Drizzle when DATABASE_URL is set,
 * per-process in-memory store otherwise (preview mode).
 */
import { eq, and, desc } from "drizzle-orm";
import { db, hasDb } from "@/lib/db";
import { postureAssessments, ttxSessions, blastInventories, exportFiles } from "@/db/schema";

export type Doc = Record<string, unknown>;

interface MemDoc { userId: string; doc: Doc }
interface MemExport { userId: string; name: string; mime: string; content: string; size: number; createdAt: string; id: number }

interface MemState {
  assessments: Map<string, MemDoc>;
  sessions: Map<string, MemDoc>;
  inventories: Map<string, MemDoc>;
  exports: MemExport[];
  exportSeq: number;
}

const g = globalThis as unknown as { __cfMem?: MemState };
const mem: MemState = (g.__cfMem ??= {
  assessments: new Map(),
  sessions: new Map(),
  inventories: new Map(),
  exports: [],
  exportSeq: 0,
});

// ---------------- assessments ----------------
export async function saveAssessment(id: string, userId: string, doc: Doc): Promise<void> {
  if (hasDb()) {
    await db().insert(postureAssessments)
      .values({ id, userId, doc: doc as Record<string, unknown> })
      .onConflictDoUpdate({ target: postureAssessments.id, set: { doc, updatedAt: new Date() } });
  } else {
    mem.assessments.set(id, { userId, doc });
  }
}

export async function getAssessment(id: string, userId: string): Promise<Doc | null> {
  if (hasDb()) {
    const rows = await db().select().from(postureAssessments)
      .where(and(eq(postureAssessments.id, id), eq(postureAssessments.userId, userId))).limit(1);
    return rows[0]?.doc ?? null;
  }
  const hit = mem.assessments.get(id);
  return hit && hit.userId === userId ? hit.doc : null;
}

export async function listAssessments(userId: string): Promise<Doc[]> {
  if (hasDb()) {
    const rows = await db().select().from(postureAssessments)
      .where(eq(postureAssessments.userId, userId)).orderBy(desc(postureAssessments.updatedAt));
    return rows.map((r) => r.doc);
  }
  return [...mem.assessments.values()]
    .filter((r) => r.userId === userId)
    .map((r) => r.doc)
    .sort((a, b) => String(b["updated"] ?? "").localeCompare(String(a["updated"] ?? "")));
}

// ---------------- ttx sessions ----------------
export async function saveSession(id: string, userId: string, doc: Doc): Promise<void> {
  if (hasDb()) {
    await db().insert(ttxSessions)
      .values({ id, userId, doc: doc as Record<string, unknown> })
      .onConflictDoUpdate({ target: ttxSessions.id, set: { doc, updatedAt: new Date() } });
  } else {
    mem.sessions.set(id, { userId, doc });
  }
}

export async function getSession(id: string, userId: string): Promise<Doc | null> {
  if (hasDb()) {
    const rows = await db().select().from(ttxSessions)
      .where(and(eq(ttxSessions.id, id), eq(ttxSessions.userId, userId))).limit(1);
    return rows[0]?.doc ?? null;
  }
  const hit = mem.sessions.get(id);
  return hit && hit.userId === userId ? hit.doc : null;
}

export async function listSessions(userId: string): Promise<Doc[]> {
  if (hasDb()) {
    const rows = await db().select().from(ttxSessions)
      .where(eq(ttxSessions.userId, userId)).orderBy(desc(ttxSessions.updatedAt));
    return rows.map((r) => r.doc);
  }
  return [...mem.sessions.values()]
    .filter((r) => r.userId === userId)
    .map((r) => r.doc)
    .sort((a, b) => String(b["updated"] ?? "").localeCompare(String(a["updated"] ?? "")));
}

// ---------------- blast inventories ----------------
export async function saveInventory(id: string, userId: string, name: string, doc: Doc): Promise<void> {
  if (hasDb()) {
    await db().insert(blastInventories)
      .values({ id, userId, name, doc })
      .onConflictDoUpdate({ target: blastInventories.id, set: { doc, name } });
  } else {
    mem.inventories.set(id, { userId, doc });
  }
}

export async function getInventory(id: string, userId: string): Promise<Doc | null> {
  if (hasDb()) {
    const rows = await db().select().from(blastInventories)
      .where(and(eq(blastInventories.id, id), eq(blastInventories.userId, userId))).limit(1);
    return rows[0]?.doc ?? null;
  }
  const hit = mem.inventories.get(id);
  return hit && hit.userId === userId ? hit.doc : null;
}

export async function listInventories(userId: string): Promise<Array<{ id: string; name: string; doc: Doc }>> {
  if (hasDb()) {
    const rows = await db().select().from(blastInventories)
      .where(eq(blastInventories.userId, userId)).orderBy(desc(blastInventories.createdAt));
    return rows.map((r) => ({ id: r.id, name: r.name, doc: r.doc }));
  }
  return [...mem.inventories.values()]
    .filter((r) => r.userId === userId)
    .map((r) => ({ id: String(r.doc["id"] ?? ""), name: String(r.doc["name"] ?? r.doc["id"] ?? ""), doc: r.doc }));
}

// ---------------- exports ----------------
export async function putExport(userId: string, name: string, mime: string, content: string): Promise<void> {
  const size = new TextEncoder().encode(content).length;
  if (hasDb()) {
    await db().delete(exportFiles).where(and(eq(exportFiles.userId, userId), eq(exportFiles.name, name)));
    await db().insert(exportFiles).values({ userId, name, mime, content, size });
  } else {
    mem.exportSeq += 1;
    mem.exports = mem.exports.filter((f) => !(f.userId === userId && f.name === name));
    mem.exports.push({ userId, name, mime, content, size, createdAt: new Date().toISOString(), id: mem.exportSeq });
  }
}

export async function getExport(userId: string, name: string): Promise<{ name: string; mime: string; content: string } | null> {
  if (hasDb()) {
    const rows = await db().select().from(exportFiles)
      .where(and(eq(exportFiles.userId, userId), eq(exportFiles.name, name))).limit(1);
    return rows[0] ?? null;
  }
  const hit = mem.exports.find((f) => f.userId === userId && f.name === name);
  return hit ?? null;
}

export async function listExports(userId: string): Promise<Array<{ name: string; mime: string; size: number; createdAt: string }>> {
  if (hasDb()) {
    const rows = await db().select().from(exportFiles)
      .where(eq(exportFiles.userId, userId)).orderBy(desc(exportFiles.createdAt)).limit(60);
    return rows.map((r) => ({ name: r.name, mime: r.mime, size: r.size, createdAt: r.createdAt.toISOString() }));
  }
  return mem.exports
    .filter((f) => f.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 60)
    .map((f) => ({ name: f.name, mime: f.mime, size: f.size, createdAt: f.createdAt }));
}
