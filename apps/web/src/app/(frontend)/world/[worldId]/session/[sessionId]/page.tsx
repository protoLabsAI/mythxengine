import { Suspense } from "react";
import { redirect } from "next/navigation";
import { GameMenuLayout } from "@/components/layouts";
import { flags } from "@/lib/flags";
import Client from "./Client";

// ============================================================================
// Loading Fallback
// ============================================================================

/**
 * Loading skeleton for the game session page
 */
function SessionLoadingFallback() {
  return (
    <GameMenuLayout preset="retro" frameVariant="simple">
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
            Loading session...
          </span>
        </div>
      </div>
    </GameMenuLayout>
  );
}

// ============================================================================
// Server Component Page
// ============================================================================

/**
 * GameSessionPage - Server component entry point
 *
 * This is a server component that wraps the client component in Suspense.
 * All client-only logic (providers, hooks, SoloSessionContent) is in Client.tsx.
 */
export default function GameSessionPage() {
  if (!flags.dev) redirect("/play");
  return (
    <Suspense fallback={<SessionLoadingFallback />}>
      <Client />
    </Suspense>
  );
}
