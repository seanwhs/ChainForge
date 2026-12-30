/**
 * Auth: Clerk when configured, transparent demo fallback otherwise.
 *
 * - With NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY + CLERK_SECRET_KEY set, every console route
 *   is protected by clerkMiddleware and data is scoped to the signed-in Clerk userId.
 * - Without keys (preview/dev), a "demo" principal is used so the console still runs;
 *   the UI surfaces a "demo mode" badge. Configure Clerk keys for real auth.
 */
import { auth, currentUser as clerkCurrentUser } from "@clerk/nextjs/server";

export const clerkEnabled = () =>
  Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);

export interface Principal {
  id: string;
  name: string;
  demo: boolean;
}

const DEMO: Principal = { id: "demo-user", name: "Demo Analyst", demo: true };

/** Returns the signed-in principal, or null when Clerk is on and nobody is signed in. */
export async function principal(): Promise<Principal | null> {
  if (!clerkEnabled()) return DEMO;
  const { userId } = await auth();
  if (!userId) return null;
  const cu = await clerkCurrentUser().catch(() => null);
  const name = cu ? [cu.firstName, cu.lastName].filter(Boolean).join(" ") || cu.username || "Analyst" : "Analyst";
  return { id: userId, name, demo: false };
}

/** For API routes: demo mode passes, Clerk mode requires sign-in (401 otherwise). */
export async function requirePrincipal(): Promise<Principal | null> {
  return principal();
}
