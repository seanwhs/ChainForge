import { SignUp } from "@clerk/nextjs";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { clerkEnabled } from "@/lib/auth";

export default function SignUpPage() {
  const clerkOn = clerkEnabled();
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      {clerkOn ? (
        <SignUp routing="path" path="/sign-up" />
      ) : (
        <div className="text-center space-y-4">
          <p className="mono text-sm text-muted-foreground">Demo mode — Clerk keys are not configured.</p>
          <Button asChild><Link href="/console">Enter console as demo user →</Link></Button>
        </div>
      )}
    </main>
  );
}
