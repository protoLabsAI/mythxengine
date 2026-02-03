import { Suspense } from "react";
import WorldsClient from "./WorldsClient";

/**
 * Loading fallback for WorldsClient
 */
function WorldsLoadingSkeleton() {
  return (
    <main className="min-h-screen bg-(--background)">
      <header className="px-6 py-4 border-b-2 border-(--foreground-muted)/30 bg-(--surface)">
        <div className="max-w-6xl mx-auto">
          <div className="h-6 w-32 bg-(--foreground-muted)/20 rounded-none animate-pulse" />
        </div>
      </header>
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="bg-(--surface) border-2 border-(--foreground-muted)/30 rounded-none p-4 animate-pulse"
            >
              <div className="flex items-start gap-3 mb-3">
                <div className="w-10 h-10 bg-(--foreground-muted)/20 rounded-none" />
                <div className="flex-1">
                  <div className="h-4 bg-(--foreground-muted)/20 rounded-none w-3/4 mb-2" />
                  <div className="h-4 w-16 bg-(--foreground-muted)/10 rounded-none" />
                </div>
              </div>
              <div className="h-3 bg-(--foreground-muted)/10 rounded-none w-full mb-2" />
              <div className="h-3 bg-(--foreground-muted)/10 rounded-none w-2/3" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

/**
 * WorldsPage - Server component for the worlds library
 *
 * Renders the worlds browser with Suspense boundary for client-only logic.
 */
export default function WorldsPage() {
  return (
    <Suspense fallback={<WorldsLoadingSkeleton />}>
      <WorldsClient />
    </Suspense>
  );
}
