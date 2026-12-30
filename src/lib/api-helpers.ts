import { NextResponse } from "next/server";
import { principal, type Principal } from "@/lib/auth";

export type Handler = (user: Principal, req: Request, params: Record<string, string>) => Promise<unknown> | unknown;

/**
 * Wraps a route handler: resolves the signed-in principal (Clerk, or demo fallback),
 * converts returns into JSON and errors into a consistent {error} envelope.
 */
export function withUser(handler: Handler) {
  return async (req: Request, ctx?: { params?: Promise<Record<string, string>> }) => {
    try {
      const user = await principal();
      if (!user) {
        return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
      }
      const params = ctx?.params ? await ctx.params : {};
      const result = await handler(user, req, params);
      if (result instanceof Response) return result;
      if (result && typeof result === "object" && "error" in (result as Record<string, unknown>)) {
        const code = (result as Record<string, unknown>)["error"] === "unauthenticated" ? 401 : 400;
        return NextResponse.json(result, { status: String((result as Record<string, unknown>)["id"] ?? "").length && (result as Record<string, unknown>)["error"] === "assessment not found" ? 404 : code });
      }
      return NextResponse.json(result);
    } catch (exc) {
      return NextResponse.json(
        { error: (exc as Error).name || "Error", detail: (exc as Error).message },
        { status: 500 },
      );
    }
  };
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { raw: text };
  } catch {
    try {
      return { raw: await req.text() };
    } catch {
      return {};
    }
  }
}

export function q(req: Request, key: string, fallback = ""): string {
  const url = new URL(req.url);
  return url.searchParams.get(key) ?? fallback;
}

export function fileResponse(content: string, name: string, mime: string, base64 = false): Response {
  const body: BodyInit = base64 ? Buffer.from(content, "base64") : content;
  return new Response(body, {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
