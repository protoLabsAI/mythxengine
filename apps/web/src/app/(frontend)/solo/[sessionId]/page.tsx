import { Suspense } from "react";
import Client from "./Client";
import { GameMenuLayout } from "@/components/layouts";

// ============================================================================
// Loading Fallback
// ============================================================================

/**
 * Loading skeleton for the solo session page
 * Uses GameMenuLayout for consistent viewport during loading
 */
function SoloLoadingFallback() {
  return (
    <GameMenuLayout preset="retro" frameVariant="simple">
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
            Loading solo session...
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
 * SoloSessionPage - Server component entry point for solo play
 *
 * This is a server component that wraps the client component in Suspense.
 * All client-only logic (providers, hooks, SoloView) is in Client.tsx.
 *
 * The Client component wraps everything in GameSessionLayout for the
 * proper viewport constraints and retro aesthetic.
 */
export default function SoloSessionPage() {
  return (
    <Suspense fallback={<SoloLoadingFallback />}>
      <Client />
    </Suspense>
  );
}
