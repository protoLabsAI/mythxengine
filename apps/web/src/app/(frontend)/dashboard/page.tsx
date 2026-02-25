import { Suspense } from "react";
import { DashboardClient } from "./Client";
import { GameMenuLayout } from "@/components/layouts";

/**
 * DashboardSkeleton - Loading state for dashboard
 * Uses GameMenuLayout for consistent viewport during loading
 */
function DashboardSkeleton() {
  return (
    <GameMenuLayout preset="retro" frameVariant="simple">
      <div className="h-full flex flex-col overflow-hidden">
        {/* Header skeleton */}
        <div className="px-4 py-3 flex items-center justify-between border-b-4 border-[var(--primary)] bg-[var(--surface)]">
          <div className="flex items-center gap-3">
            <div className="w-4 h-4 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
            <div className="w-16 h-4 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
          </div>
        </div>

        {/* Content skeleton */}
        <div className="flex-1 p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 h-full">
            {/* Left column */}
            <div className="space-y-4">
              <div className="border-4 border-[var(--primary)] bg-[var(--surface)] p-4">
                <div className="h-4 w-32 bg-[var(--foreground-muted)]/20 animate-pixel-pulse mb-4" />
                <div className="grid grid-cols-2 gap-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-12 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
                    />
                  ))}
                </div>
              </div>
              <div className="border-2 border-[var(--foreground-muted)] bg-[var(--surface)] p-4">
                <div className="h-4 w-24 bg-[var(--foreground-muted)]/20 animate-pixel-pulse mb-4" />
                <div className="space-y-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-14 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Right column */}
            <div className="space-y-4">
              <div className="border-4 border-[var(--primary)] bg-[var(--surface)] p-4">
                <div className="h-4 w-32 bg-[var(--foreground-muted)]/20 animate-pixel-pulse mb-4" />
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-10 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
                    />
                  ))}
                </div>
              </div>
              <div className="border-2 border-[var(--foreground-muted)] bg-[var(--surface)] p-4">
                <div className="h-4 w-24 bg-[var(--foreground-muted)]/20 animate-pixel-pulse mb-4" />
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-10 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </GameMenuLayout>
  );
}

/**
 * DashboardPage - Server component wrapper
 *
 * Status screen showing player stats, recent sessions, and quick actions.
 * Uses GameMenuLayout for viewport constraints.
 */
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardClient />
    </Suspense>
  );
}
