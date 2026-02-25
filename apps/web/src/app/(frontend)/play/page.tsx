import { Suspense } from "react";
import { PlayPageClient } from "./Client";
import { GameMenuLayout } from "@/components/layouts";

/**
 * PlayPageSkeleton - Loading state for play page
 * Uses GameMenuLayout for consistent viewport during loading
 */
function PlayPageSkeleton() {
  return (
    <GameMenuLayout preset="retro" frameVariant="simple">
      <div className="h-full flex flex-col overflow-hidden">
        {/* Header skeleton */}
        <div className="px-4 py-3 flex items-center justify-between border-b-4 border-[var(--primary)] bg-[var(--surface)]">
          <div className="flex items-center gap-3">
            <div className="w-4 h-4 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
            <div className="w-32 h-4 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
          </div>
        </div>

        {/* Content skeleton */}
        <div className="flex-1 p-4 space-y-6">
          {/* Quick join skeleton */}
          <div className="border-4 border-[var(--primary)] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <div className="h-4 w-48 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
              </div>
              <div className="w-72 h-10 bg-[var(--foreground-muted)]/10 animate-pixel-pulse" />
            </div>
          </div>

          {/* Actions grid skeleton */}
          <div className="grid grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="border-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)] p-4 text-center"
              >
                <div className="w-8 h-8 mx-auto mb-2 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
                <div className="h-4 w-24 mx-auto mb-1 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
                <div className="h-3 w-20 mx-auto bg-[var(--foreground-muted)]/10 animate-pixel-pulse" />
              </div>
            ))}
          </div>

          {/* Sessions skeleton */}
          <div className="border-2 border-[var(--foreground-muted)] bg-[var(--surface)] p-4">
            <div className="h-4 w-32 bg-[var(--foreground-muted)]/20 animate-pixel-pulse mb-4" />
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 bg-[var(--foreground-muted)]/10 animate-pixel-pulse" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </GameMenuLayout>
  );
}

/**
 * PlayPage - Server component wrapper
 *
 * Multiplayer lobby screen for joining and creating sessions.
 * Uses GameMenuLayout for viewport constraints.
 */
export default function PlayPage() {
  return (
    <Suspense fallback={<PlayPageSkeleton />}>
      <PlayPageClient />
    </Suspense>
  );
}
