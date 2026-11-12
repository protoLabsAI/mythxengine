import { Suspense } from "react";
import { HomeClient } from "./HomeClient";
import { AppShell } from "@/components/layouts";

/**
 * Loading fallback for HomeClient
 */
function MenuSkeleton() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center">
      <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 p-8">
        <p className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground-muted)] text-center animate-pixel-pulse">
          Loading...
        </p>
      </div>
    </div>
  );
}

/**
 * HomePage — title screen.
 *
 * Wrapped in AppShell for the universal 4:3 chrome (#296). Skips the
 * AppBar — home has no "back" target and the title is the page's
 * identity, so any breadcrumb chrome would fight it. The ornate frame
 * + vignette effect from the legacy GameMenuLayout are kept by passing
 * the same options into AppShell.
 */
export default function HomePage() {
  return (
    <AppShell frameVariant="ornate" effect="vignette">
      <div className="flex-1 flex flex-col items-center justify-center p-8 relative">
        {/* Title Section */}
        <div className="text-center mb-12">
          {/* Shrinks to fit a phone, capped at the desktop's text-5xl (#695) */}
          <h1 className="font-pixel text-[length:clamp(1.5rem,7vw,3rem)] leading-none text-[var(--primary)] mb-2 tracking-wider">
            MythxEngine
          </h1>
          <div className="flex items-center justify-center gap-2">
            <span className="block h-[2px] w-8 sm:w-16 bg-[var(--accent)]" />
            <span className="font-pixel text-[length:var(--typo-body)] text-[var(--accent)] whitespace-nowrap">
              AI Powered RPG
            </span>
            <span className="block h-[2px] w-8 sm:w-16 bg-[var(--accent)]" />
          </div>
        </div>

        {/* Menu */}
        <div className="w-full max-w-sm">
          <Suspense fallback={<MenuSkeleton />}>
            <HomeClient />
          </Suspense>
        </div>

        {/* Version — resolved at build time from apps/desktop/package.json
            via next.config.ts. Falls back to "dev" when running in a
            worktree without the desktop app present. */}
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mt-12 absolute bottom-6 right-6">
          v{process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"}
        </p>
      </div>
    </AppShell>
  );
}
