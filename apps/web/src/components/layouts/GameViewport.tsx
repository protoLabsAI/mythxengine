"use client";

import { cn } from "@/lib/utils";
import { CSSProperties, ReactNode } from "react";

const GRID_UNIT = 8;
const toGrid = (n: number) => Math.round(n / GRID_UNIT) * GRID_UNIT;

/**
 * Preset viewport configurations for common use cases
 */
export const viewportPresets = {
  /** Modern web default - works well on 1080p+ displays */
  standard: {
    maxWidth: 1280,
    maxHeight: 720,
    aspectRatio: "auto" as const,
  },
  /** Widescreen cinematic - for larger displays */
  widescreen: {
    maxWidth: 1920,
    maxHeight: 1080,
    aspectRatio: "16:9" as const,
  },
  /** Classic retro 4:3 — authentic 16-bit feel. The canonical app
   * viewport size. Sized to fit the Tauri window's 960×720 minimum
   * with a small bezel, so the 4:3 frame actually renders inside
   * the desktop shell instead of falling back to mobile mode. */
  retro: {
    maxWidth: 1024,
    maxHeight: 768,
    aspectRatio: "4:3" as const,
  },
  /** Compact - for embedded or windowed use */
  compact: {
    maxWidth: 960,
    maxHeight: 540,
    aspectRatio: "16:9" as const,
  },
};

export interface GameViewportProps {
  /** Child content to render within the viewport */
  children: ReactNode;
  /** Aspect ratio constraint - 'auto' allows natural flow */
  aspectRatio?: "16:9" | "4:3" | "auto";
  /** Maximum width in pixels (will be grid-aligned to 8px) */
  maxWidth?: number;
  /** Maximum height in pixels (will be grid-aligned to 8px) */
  maxHeight?: number;
  /** Minimum width in pixels (will be grid-aligned to 8px) */
  minWidth?: number;
  /** Additional CSS classes for the outer container */
  outerClassName?: string;
  /** Decorative frame style around the viewport */
  frameVariant?: "none" | "simple" | "ornate" | "terminal";
  /** Whether to center the viewport on the page */
  centerOnPage?: boolean;
}

/**
 * GameViewport - Constrains game UI to a maximum size and aspect ratio
 *
 * Prevents the layout from stretching across large displays while maintaining
 * the retro 16-bit aesthetic. Use with ScreenFrame and SplitLayout for the
 * complete game layout system.
 *
 * @example
 * ```tsx
 * // Standard web layout
 * <GameViewport {...viewportPresets.standard}>
 *   <ScreenFrame effect="scanlines">
 *     <SplitLayout ... />
 *   </ScreenFrame>
 * </GameViewport>
 *
 * // Retro 4:3 with ornate frame
 * <GameViewport {...viewportPresets.retro} frameVariant="ornate">
 *   <ScreenFrame effect="crt">
 *     <YourContent />
 *   </ScreenFrame>
 * </GameViewport>
 * ```
 */
export function GameViewport({
  children,
  aspectRatio = "4:3",
  maxWidth = 1024,
  maxHeight = 768,
  minWidth = 320,
  outerClassName,
  frameVariant = "none",
  centerOnPage = true,
}: GameViewportProps) {
  const gridMaxWidth = toGrid(maxWidth);
  const gridMaxHeight = toGrid(maxHeight);
  const gridMinWidth = toGrid(minWidth);

  // Calculate padding percentage for aspect ratio box technique
  const aspectPadding =
    aspectRatio === "4:3" ? "75%" : aspectRatio === "16:9" ? "56.25%" : undefined;

  // A fixed-ratio box gets its height from its width (padding-bottom), so
  // CSS max-height cannot cap it. Cap the width instead: at the ratio, a
  // width of maxHeight × (w/h) is exactly maxHeight tall.
  const ratio = aspectRatio === "4:3" ? 4 / 3 : aspectRatio === "16:9" ? 16 / 9 : undefined;
  const effectiveMaxWidth = ratio
    ? Math.min(gridMaxWidth, Math.floor(gridMaxHeight * ratio))
    : gridMaxWidth;

  const viewportStyle: CSSProperties = {
    maxWidth: effectiveMaxWidth,
    maxHeight: aspectPadding ? undefined : gridMaxHeight,
    minWidth: gridMinWidth,
    width: "100%",
    height: aspectPadding ? undefined : "100%",
  };

  const frameClasses: Record<NonNullable<GameViewportProps["frameVariant"]>, string> = {
    none: "",
    simple: "border-2 border-[var(--foreground-muted)]/30",
    ornate:
      "border-2 border-[var(--primary)]/40 shadow-[3px_3px_0_color-mix(in_srgb,var(--primary)_15%,transparent)]",
    terminal:
      "border-2 border-[var(--accent)]/50 shadow-[3px_3px_0_color-mix(in_srgb,var(--accent)_20%,transparent)]",
  };

  return (
    <div
      className={cn(
        "h-dvh w-full bg-[var(--background-primary,var(--background))]",
        centerOnPage && "flex items-center justify-center",
        outerClassName
      )}
    >
      {aspectPadding ? (
        <>
          {/* Mobile only: full-screen, no aspect ratio constraint.
              The 4:3 frame kicks in at sm+ so the desktop Tauri
              window (min 960×720) renders inside the frame instead
              of falling back to mobile mode. */}
          <div
            className={cn(
              "sm:hidden h-full w-full overflow-hidden app-no-drag",
              frameClasses[frameVariant]
            )}
          >
            {children}
          </div>
          {/* Desktop (sm+): aspect ratio box technique for fixed ratios */}
          <div style={viewportStyle} className="relative hidden sm:block">
            <div style={{ paddingBottom: aspectPadding }} className="relative w-full">
              <div
                className={cn(
                  "absolute inset-0 overflow-hidden app-no-drag",
                  frameClasses[frameVariant]
                )}
              >
                {children}
              </div>
            </div>
          </div>
        </>
      ) : (
        // Auto aspect ratio - just constrain dimensions
        <div
          style={viewportStyle}
          className={cn("overflow-hidden app-no-drag", frameClasses[frameVariant])}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export default GameViewport;
