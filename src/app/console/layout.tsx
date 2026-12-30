import { ConsoleShell } from "@/components/console-shell";
import { clerkEnabled } from "@/lib/auth";

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return <ConsoleShell clerkEnabled={clerkEnabled()}>{children}</ConsoleShell>;
}
