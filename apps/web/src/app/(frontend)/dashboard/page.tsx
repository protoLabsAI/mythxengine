import { Suspense } from "react";
import { cn } from "@/lib/utils";
import { DashboardClient } from "./Client";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * DashboardSkeleton - Loading state for dashboard
 */
function DashboardSkeleton() {
  return (
    <main className="min-h-screen bg-[var(--background)]">
      {/* Header skeleton */}
      <header
        className={cn(
          "px-6 py-4",
          "border-b-2 border-[var(--foreground-muted)]/30",
          "bg-[var(--surface)]"
        )}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse" />
            <div className="w-24 h-5 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse" />
          </div>
        </div>
      </header>

      {/* Main content skeleton */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Stats skeleton */}
        <section>
          <div className="w-16 h-3 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse mb-4" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className={cn(pixelSurface, "rounded-none p-4 animate-pulse")}>
                <div className="flex items-start justify-between mb-3">
                  <div className="h-8 w-8 bg-[var(--foreground-muted)]/20 rounded-none" />
                  <div className="h-4 w-12 bg-[var(--foreground-muted)]/10 rounded-none" />
                </div>
                <div className="h-8 w-20 bg-[var(--foreground-muted)]/20 rounded-none mb-2" />
                <div className="h-3 w-24 bg-[var(--foreground-muted)]/10 rounded-none" />
              </div>
            ))}
          </div>
        </section>

        {/* Quick actions skeleton */}
        <section className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={cn(pixelSurface, "rounded-none p-4 animate-pulse")}>
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 bg-[var(--foreground-muted)]/20 rounded-none" />
                <div>
                  <div className="h-4 w-24 bg-[var(--foreground-muted)]/20 rounded-none mb-1" />
                  <div className="h-3 w-32 bg-[var(--foreground-muted)]/10 rounded-none" />
                </div>
              </div>
            </div>
          ))}
        </section>

        {/* Tabs skeleton */}
        <section>
          <div className="flex gap-1 border-b-2 border-[var(--foreground-muted)]/30 bg-[var(--surface)]">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="px-4 py-3">
                <div className="h-4 w-20 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse" />
              </div>
            ))}
          </div>
          <div className="py-4 grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className={cn(pixelSurface, "rounded-none p-4 animate-pulse")}>
                <div className="h-5 w-32 bg-[var(--foreground-muted)]/20 rounded-none mb-2" />
                <div className="h-3 w-24 bg-[var(--foreground-muted)]/10 rounded-none" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

/**
 * DashboardPage - Server component wrapper
 *
 * Renders the DashboardClient inside a Suspense boundary
 * with DashboardSkeleton as the fallback.
 */
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardClient />
    </Suspense>
  );
}
