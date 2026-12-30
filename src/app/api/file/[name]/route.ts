import { exportFile } from "@/lib/service";
import { withUser, fileResponse } from "@/lib/api-helpers";
import { NextResponse } from "next/server";
const MIME: Record<string, string> = {
  zip: "application/zip", pdf: "application/pdf", csv: "text/csv", md: "text/markdown",
  json: "application/json", html: "text/html", yml: "text/yaml", spl: "text/plain",
  esql: "text/plain", kql: "text/plain", txt: "text/plain",
};
export const GET = withUser(async (user, _req, params) => {
  const name = decodeURIComponent(params.name);
  const file = await exportFile(user, name);
  if (!file) return NextResponse.json({ error: "file not found", name }, { status: 404 });
  const ext = name.includes(".") ? name.split(".").pop()! : "txt";
  return fileResponse(file.content, name, MIME[ext] ?? "text/plain", ext === "zip");
});
export const dynamic = "force-dynamic";
