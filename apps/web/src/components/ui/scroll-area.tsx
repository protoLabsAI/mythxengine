"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface ScrollAreaProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  /** Visual variant */
  variant?: "default" | "pixel";
  /** Show pixel-style scrollbar (default true for pixel variant) */
  pixelScrollbar?: boolean;
  /** Orientation for scrollbar visibility */
  orientation?: "vertical" | "horizontal" | "both";
}

/**
 * ScrollArea component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Supports pixel-perfect design patterns with retro aesthetic.
 *
 * @example
 * ```tsx
 * // Default scroll area
 * <ScrollArea className="h-[200px]">
 *   <div>Scrollable content...</div>
 * </ScrollArea>
 *
 * // Pixel-style retro scroll area
 * <ScrollArea variant="pixel" pixelScrollbar>
 *   <div>Retro scrollable content...</div>
 * </ScrollArea>
 * ```
 */
const ScrollArea = React.forwardRef<HTMLDivElement, ScrollAreaProps>(
  ({ className, children, variant = "default", pixelScrollbar, orientation = "vertical", ...props }, ref) => {
    const isPixel = variant === "pixel";
    const showPixelScrollbar = pixelScrollbar ?? isPixel;

    return (
      <div
        ref={ref}
        className={cn(
          "relative",
          orientation === "vertical" && "overflow-y-auto overflow-x-hidden",
          orientation === "horizontal" && "overflow-x-auto overflow-y-hidden",
          orientation === "both" && "overflow-auto",
          // Pixel-style scrollbar with chunky retro aesthetic
          showPixelScrollbar && [
            // Scrollbar width - chunky 8px for retro feel
            "[&::-webkit-scrollbar]:w-2",
            "[&::-webkit-scrollbar]:h-2",
            // Track - subtle background
            "[&::-webkit-scrollbar-track]:bg-[var(--surface,var(--background))]",
            "[&::-webkit-scrollbar-track]:border-l",
            "[&::-webkit-scrollbar-track]:border-[var(--foreground-muted)]/20",
            // Thumb - chunky pixel style with border
            "[&::-webkit-scrollbar-thumb]:bg-[var(--primary)]/40",
            "[&::-webkit-scrollbar-thumb]:border-2",
            "[&::-webkit-scrollbar-thumb]:border-[var(--primary)]/20",
            "[&::-webkit-scrollbar-thumb]:transition-colors",
            "[&::-webkit-scrollbar-thumb]:duration-150",
            // Hover state - brighter
            "[&::-webkit-scrollbar-thumb:hover]:bg-[var(--primary)]/60",
            "[&::-webkit-scrollbar-thumb:hover]:border-[var(--primary)]/40",
            // Active/dragging state
            "[&::-webkit-scrollbar-thumb:active]:bg-[var(--primary)]/80",
            // Corner styling
            "[&::-webkit-scrollbar-corner]:bg-[var(--surface,var(--background))]",
            // Firefox support
            "scrollbar-width-thin",
            "scrollbar-color-[var(--primary)]/40_[var(--surface,var(--background))]",
          ],
          // Pixel variant adds border styling
          isPixel && "rounded-none",
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
ScrollArea.displayName = "ScrollArea";

export { ScrollArea };
