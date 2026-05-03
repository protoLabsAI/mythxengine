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
   * viewport size. Sizing variants (sm/md/lg) deferred post-MVP. */
  retro: {
    maxWidth: 1280,
    maxHeight: 960,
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

  const viewportStyle: CSSProperties = {
    maxWidth: gridMaxWidth,
    maxHeight: aspectPadding ? undefined : gridMaxHeight,
    minWidth: gridMinWidth,
    width: "100%",
    height: aspectPadding ? undefined : "100%",
  };

  const frameClasses: Record<NonNullable<GameViewportProps["frameVariant"]>, string> = {
    none: "",
    simple: "border-2 border-[var(--foreground-muted)]/30",
    ornate:
      "border-2 border-[var(--primary)]/40 shadow-[0_0_12px_rgba(var(--color-primary-rgb,139,92,246),0.15)]",
    terminal:
      "border-2 border-[var(--accent)]/50 shadow-[0_0_8px_rgba(var(--color-accent-rgb,139,92,246),0.2)]",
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
          {/* Mobile + tablet: full-screen, no aspect ratio constraint.
              The 4:3 frame only kicks in on lg+ where there's room
              to render it without squashing the content. */}
          <div
            className={cn("lg:hidden h-full w-full overflow-hidden", frameClasses[frameVariant])}
          >
            {children}
          </div>
          {/* Desktop (lg+): aspect ratio box technique for fixed ratios */}
          <div style={viewportStyle} className="relative hidden lg:block">
            <div style={{ paddingBottom: aspectPadding }} className="relative w-full">
              <div className={cn("absolute inset-0 overflow-hidden", frameClasses[frameVariant])}>
                {children}
              </div>
            </div>
          </div>
        </>
      ) : (
        // Auto aspect ratio - just constrain dimensions
        <div style={viewportStyle} className={cn("overflow-hidden", frameClasses[frameVariant])}>
          {children}
        </div>
      )}
    </div>
  );
}

export default GameViewport;
