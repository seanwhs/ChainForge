import { pgTable, text, jsonb, timestamp, integer, serial, index } from "drizzle-orm/pg-core";

type Doc = Record<string, unknown>;

/** Per-user posture assessments (chainforge store/assessments/*.json -> Neon jsonb). */
export const postureAssessments = pgTable(
  "posture_assessments",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    doc: jsonb("doc").$type<Doc>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("posture_assessments_user_idx").on(t.userId)],
);

/** Tabletop exercise sessions (store/sessions/*.json -> Neon jsonb). */
export const ttxSessions = pgTable(
  "ttx_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    doc: jsonb("doc").$type<Doc>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("ttx_sessions_user_idx").on(t.userId)],
);

/** Imported blast-radius inventories (data/inventories/<slug>.json -> Neon jsonb). */
export const blastInventories = pgTable(
  "blast_inventories",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    doc: jsonb("doc").$type<Doc>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("blast_inventories_user_idx").on(t.userId)],
);

/** Generated artifacts: board reports, studio outputs, content packs (exports_root/ -> Neon). */
export const exportFiles = pgTable(
  "export_files",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    content: text("content").notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("export_files_user_idx").on(t.userId)],
);
