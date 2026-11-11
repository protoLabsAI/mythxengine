import { Suspense } from "react";
import NewSoloClient from "./NewSoloClient";

// ============================================================================
// Loading Fallback
// ============================================================================

/**
 * Loading skeleton for the solo wizard
 */
function SoloWizardLoadingFallback() {
  return (
    <main className="h-screen bg-[var(--background)] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
        <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
          Loading wizard...
        </span>
      </div>
    </main>
  );
}

// ============================================================================
// Metadata
// ============================================================================

export const metadata = {
  title: "New Solo Adventure | MythxEngine",
  description: "Create a new solo play session with world and character selection",
};

// ============================================================================
// Server Component Page
// ============================================================================

/**
 * NewSoloPage - Server component entry point for the solo wizard
 *
 * Wraps the client component in Suspense for loading state handling.
 */
export default function NewSoloPage() {
  return (
    <Suspense fallback={<SoloWizardLoadingFallback />}>
      <NewSoloClient />
    </Suspense>
  );
}
