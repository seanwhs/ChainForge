import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";
import { clerkEnabled } from "@/lib/auth";

/**
 * Server component: wraps the app in ClerkProvider when keys are configured.
 * Must not be a client component, because CLERK_SECRET_KEY only exists on the server.
 */
export function MaybeClerkProvider({ children }: { children: ReactNode }) {
  if (!clerkEnabled()) return <>{children}</>;
  return <ClerkProvider>{children}</ClerkProvider>;
}
