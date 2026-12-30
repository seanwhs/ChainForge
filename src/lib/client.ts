"use client";

import type { Dict } from "@/lib/engine/registry";

export type { Dict };

export interface ChainStage {
  id: string;
  n: number;
  label: string;
  failure_category: string;
  risk: number;
  controls: number;
  preventive: number;
  detections: number;
  telemetry: number;
  stage_summary: string;
}

export type ChainState = "proven" | "partial" | "gap" | "reached" | "void";

export interface ChainMeasureRow {
  state: ChainState;
  pct?: number;
  detail?: string;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error((json.error ?? `request failed (${res.status})`) as string);
  }
  return json;
}

export const post = <T,>(path: string, body?: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export function fmtPct(v: unknown): string {
  return `${typeof v === "number" ? v.toFixed(1).replace(/\.0$/, "") : "0"}%`;
}

export function download(file: string): void {
  const a = document.createElement("a");
  a.href = `/api/file/${encodeURIComponent(file)}`;
  a.download = file;
  a.click();
}

export function openReport(file: string): void {
  window.open(`/api/file/${encodeURIComponent(file)}`, "_blank");
}

export function humanBytesSafe(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Fetch a stored export as raw text (report previews, artifact previews). */
export async function fetchFile(name: string): Promise<string> {
  const res = await fetch(`/api/file/${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error(`file not found: ${name}`);
  return res.text();
}
