import { Suspense } from "react";
import { cn } from "@/lib/utils";
import { PlayPageClient } from "./Client";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * PlayPageSkeleton - Loading state for play page
 */
function PlayPageSkeleton() {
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
            <div className="w-16 h-5 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse" />
          </div>
        </div>
      </header>

      {/* Main content skeleton */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Quick Join skeleton */}
        <section className={cn(pixelSurface, "rounded-none p-6")}>
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            <div className="flex-1">
              <div className="w-24 h-4 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse mb-2" />
              <div className="w-48 h-3 bg-[var(--foreground-muted)]/10 rounded-none animate-pulse" />
            </div>
            <div className="md:w-96 h-12 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse" />
          </div>
        </section>

        {/* Create New skeleton */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={cn(pixelSurface, "rounded-none p-6 animate-pulse")}>
              <div className="w-8 h-8 bg-[var(--foreground-muted)]/20 rounded-none mb-3" />
              <div className="w-24 h-4 bg-[var(--foreground-muted)]/20 rounded-none mb-1" />
              <div className="w-36 h-3 bg-[var(--foreground-muted)]/10 rounded-none" />
            </div>
          ))}
        </section>

        {/* Active Sessions skeleton */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <div className="w-32 h-4 bg-[var(--foreground-muted)]/20 rounded-none animate-pulse" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className={cn(pixelSurface, "rounded-none p-4 animate-pulse")}>
                <div className="h-5 w-32 bg-[var(--foreground-muted)]/20 rounded-none mb-2" />
                <div className="h-3 w-24 bg-[var(--foreground-muted)]/10 rounded-none mb-2" />
                <div className="h-3 w-20 bg-[var(--foreground-muted)]/10 rounded-none" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

/**
 * PlayPage - Server component wrapper
 *
 * Renders the PlayPageClient inside a Suspense boundary
 * with PlayPageSkeleton as the fallback.
 */
export default function PlayPage() {
  return (
    <Suspense fallback={<PlayPageSkeleton />}>
      <PlayPageClient />
    </Suspense>
  );
}
