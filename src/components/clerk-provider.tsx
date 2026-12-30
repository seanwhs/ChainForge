"use client";

import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";

/**
 * Wraps children in ClerkProvider when keys are configured; renders children
 * unchanged in demo mode so the console previews without a Clerk instance.
 */
export function MaybeClerkProvider({ children }: { children: ReactNode }) {
  const enabled = Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
  );
  if (!enabled) return <>{children}</>;
  return <ClerkProvider>{children}</ClerkProvider>;
}
