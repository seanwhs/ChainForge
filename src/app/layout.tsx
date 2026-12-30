import type { Metadata } from "next";
import { Bricolage_Grotesque, IBM_Plex_Mono, Public_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { MaybeClerkProvider } from "@/components/clerk-provider";
import { Theme } from "@/components/theme";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", weight: ["400", "600", "700", "800"] });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-mono-plex", weight: ["400", "500", "600"] });
const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-body", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "Greymatter Chain Forge — AI Defense Console",
  description:
    "Detection content, control posture, blast radius and tabletop exercises from one canonical registry. Next.js 16 · React 19 · Clerk · Neon Postgres.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${bricolage.variable} ${plexMono.variable} ${publicSans.variable}`}>
      <body className="min-h-screen bg-background text-foreground antialiased font-body">
        <Theme><MaybeClerkProvider>
          {children}
          <Toaster position="bottom-center" />
        </MaybeClerkProvider></Theme>
      </body>
    </html>
  );
}
