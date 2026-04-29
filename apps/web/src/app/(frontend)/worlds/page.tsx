import { Suspense } from "react";
import { redirect } from "next/navigation";
import WorldsClient from "./WorldsClient";
import { GameMenuLayout } from "@/components/layouts";
import { flags } from "@/lib/flags";

/**
 * Loading fallback for WorldsClient
 * Uses GameMenuLayout for consistent viewport during loading
 */
function WorldsLoadingSkeleton() {
  return (
    <GameMenuLayout preset="retro" frameVariant="simple">
      <div className="h-full flex flex-col overflow-hidden">
        {/* Header skeleton */}
        <div className="px-4 py-3 flex items-center justify-between border-b-4 border-[var(--primary)] bg-[var(--surface)]">
          <div className="flex items-center gap-3">
            <div className="w-4 h-4 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
            <div className="w-24 h-4 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
          </div>
        </div>

        {/* Content skeleton */}
        <div className="flex-1 p-4 space-y-6">
          {/* Create world CTA skeleton */}
          <div className="border-4 border-[var(--primary)] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <div className="h-4 w-64 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
              </div>
              <div className="w-32 h-10 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
            </div>
          </div>

          {/* Filters skeleton */}
          <div className="flex gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="w-24 h-8 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
              />
            ))}
          </div>

          {/* Worlds grid skeleton */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 p-4"
              >
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-10 h-10 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
                  <div className="flex-1">
                    <div className="h-4 bg-[var(--foreground-muted)]/20 w-3/4 mb-2 animate-pixel-pulse" />
                    <div className="h-4 w-16 bg-[var(--foreground-muted)]/10 animate-pixel-pulse" />
                  </div>
                </div>
                <div className="h-3 bg-[var(--foreground-muted)]/10 w-full mb-2 animate-pixel-pulse" />
                <div className="h-3 bg-[var(--foreground-muted)]/10 w-2/3 animate-pixel-pulse" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </GameMenuLayout>
  );
}

/**
 * WorldsPage - Server component for the worlds library
 *
 * World map/selection screen for browsing and filtering world packs.
 * Uses GameMenuLayout for viewport constraints.
 */
export default function WorldsPage() {
  if (!flags.dev) redirect("/play");
  return (
    <Suspense fallback={<WorldsLoadingSkeleton />}>
      <WorldsClient />
    </Suspense>
  );
}
