import { NextResponse, type NextRequest } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isProtected = createRouteMatcher(["/console(.*)"]);

/**
 * Clerk middleware when keys are configured; transparent pass-through in demo mode
 * (the console renders with a demo principal — see src/lib/auth.ts).
 */
const handler = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
  ? clerkMiddleware(async (auth, req) => {
      if (isProtected(req)) await auth.protect();
    })
  : function demo(_req: NextRequest) {
      return NextResponse.next();
    };

export default function middleware(req: NextRequest, ctx: Parameters<typeof handler>[1]) {
  return handler(req, ctx);
}

export const config = {
  matcher: ["/((?!_next|.*\\..*).*)", "/", "/(api|trpc)(.*)"],
};
