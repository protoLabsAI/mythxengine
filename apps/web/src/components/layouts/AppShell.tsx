"use client";

/**
 * AppShell — the universal app chrome.
 *
 * Wraps the children in the canonical 4:3 GameViewport + ScreenFrame
 * so every primary route ships with the same retro frame, scanlines,
 * and viewport constraints. This is the answer to "the world-browser
 * doesn't fit because it's wrapped in play-time chrome": the chrome
 * IS uniform — what changes per phase is the in-frame layout density.
 *
 * Mobile + tablet (below lg): full-screen, no 4:3 box, no bezel
 * decoration. The constraint kicks in at lg+ where there's room for
 * the frame without squashing content.
 *
 * Sizing variants (sm/md/lg) are post-MVP — for now there's a single
 * canonical size baked into viewportPresets.retro (1280×960 @ 4:3).
 *
 * @example
 * ```tsx
 * <AppShell>
 *   <AppBar
 *     breadcrumbs={[{ label: "Home", href: "/" }, { label: world.name }]}
 *     actions={<PixelButton onClick={onStart}>Start Session</PixelButton>}
 *   />
 *   <WorldBrowser worldId={worldId} worldName={world.name} />
 * </AppShell>
 * ```
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GameViewport, viewportPresets } from "./GameViewport";
import { ScreenFrame, type ScreenEffect } from "./ScreenFrame";

export interface AppShellProps {
  /** Page content. Typically `<AppBar />` followed by the route's view. */
  children: ReactNode;
  /**
   * CRT/vignette overlay. Defaults to "vignette" — subtle, doesn't
   * eat readability the way a full CRT bleed would. Sessions can
   * override to "crt" for a more authentic in-game feel.
   */
  effect?: ScreenEffect;
  /**
   * Scanlines overlay — independent of `effect`. Defaults to off
   * since scanlines hurt readability for editorial workflows
   * (workspace phase). Session phases can opt in.
   */
  scanlines?: boolean;
  /**
   * Master toggle. Set false on dev/debug routes that need the
   * universal frame for visual continuity but want effects muted.
   */
  effectsEnabled?: boolean;
  /**
   * Visual border around the 4:3 viewport. "simple" by default;
   * "ornate" / "terminal" for marketing pages or genre overrides.
   */
  frameVariant?: "none" | "simple" | "ornate" | "terminal";
  /** Additional classes on the inner content wrapper. */
  contentClassName?: string;
}

export function AppShell({
  children,
  effect = "vignette",
  scanlines = false,
  effectsEnabled = true,
  frameVariant = "simple",
  contentClassName,
}: AppShellProps) {
  return (
    <GameViewport {...viewportPresets.retro} frameVariant={frameVariant}>
      <ScreenFrame effect={effect} scanlines={scanlines} effectsEnabled={effectsEnabled}>
        <div className={cn("flex h-full w-full flex-col", contentClassName)}>{children}</div>
      </ScreenFrame>
    </GameViewport>
  );
}

export default AppShell;
