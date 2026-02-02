import { Suspense } from "react";
import Client from "./Client";

// ============================================================================
// Loading Fallback
// ============================================================================

/**
 * Loading skeleton for the solo session page
 */
function SoloLoadingFallback() {
  return (
    <main className="h-screen bg-[var(--background)] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-spin" />
        <span className="text-[var(--foreground-muted)] text-sm font-pixel">
          Loading solo session...
        </span>
      </div>
    </main>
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
 */
export default function SoloSessionPage() {
  return (
    <Suspense fallback={<SoloLoadingFallback />}>
      <Client />
    </Suspense>
  );
}
