import { Suspense } from "react";
import { HomeClient } from "./HomeClient";
import { GameMenuLayout } from "@/components/layouts";

/**
 * Loading fallback for HomeClient
 */
function MenuSkeleton() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center">
      <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 p-8">
        <p className="font-pixel text-sm text-[var(--foreground-muted)] text-center animate-pixel-pulse">
          Loading...
        </p>
      </div>
    </div>
  );
}

/**
 * HomePage - Title Screen
 *
 * Full viewport game title screen with ornate frame.
 * Classic RPG main menu aesthetic.
 *
 * Layout:
 * ```
 * ┌──────────────────────────────────────────┐
 * │                                          │
 * │            MythxEngine                   │
 * │           ═══════════════                │
 * │                                          │
 * │          > NEW ADVENTURE                 │
 * │            CONTINUE                      │
 * │            MULTIPLAYER                   │
 * │            WORLD FORGE                   │
 * │                                          │
 * │                        v0.1.0            │
 * └──────────────────────────────────────────┘
 * ```
 */
export default function HomePage() {
  return (
    <GameMenuLayout preset="standard" frameVariant="ornate" screenEffect="vignette">
      <div className="flex-1 flex flex-col items-center justify-center p-8">
        {/* Title Section */}
        <div className="text-center mb-12">
          <h1 className="font-pixel text-5xl text-[var(--primary)] mb-2 tracking-wider">
            MythxEngine
          </h1>
          <div className="flex items-center justify-center gap-2">
            <span className="block h-[2px] w-16 bg-[var(--accent)]" />
            <span className="font-pixel text-xs text-[var(--accent)]">AI TABLETOP RPG</span>
            <span className="block h-[2px] w-16 bg-[var(--accent)]" />
          </div>
        </div>

        {/* Menu */}
        <div className="w-full max-w-sm">
          <Suspense fallback={<MenuSkeleton />}>
            <HomeClient />
          </Suspense>
        </div>

        {/* Version */}
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mt-12 absolute bottom-6 right-6">
          v0.1.0
        </p>

        {/* Press Start hint */}
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)]/60 mt-8 animate-pixel-pulse">
          Use arrow keys or W/S to navigate
        </p>
      </div>
    </GameMenuLayout>
  );
}
