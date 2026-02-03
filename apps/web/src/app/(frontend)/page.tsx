import { Suspense } from "react";
import { HomeClient } from "./HomeClient";

/**
 * Loading fallback for HomeClient
 */
function MenuSkeleton() {
  return (
    <div className="bg-(--surface) border-2 border-(--foreground-muted)/30 p-8">
      <p className="font-pixel text-sm text-(--foreground-muted) text-center animate-pulse">
        Loading...
      </p>
    </div>
  );
}

/**
 * HomePage - Server component for the main landing page
 *
 * Renders the game menu with Suspense boundary for client-only logic.
 */
export default function HomePage() {
  return (
    <main className="min-h-screen bg-(--background) flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Game Title */}
        <h1 className="font-pixel text-4xl text-(--primary) text-center mb-8">
          RPG MCP
        </h1>

        {/* Main Menu */}
        <Suspense fallback={<MenuSkeleton />}>
          <HomeClient />
        </Suspense>

        {/* Version */}
        <p className="font-pixel text-xs text-(--foreground-muted) text-center mt-8">
          v0.1.0
        </p>
      </div>
    </main>
  );
}
