"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface ScrollAreaProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  /** Visual variant */
  variant?: "default" | "pixel";
  /** Show pixel-style scrollbar */
  pixelScrollbar?: boolean;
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
  ({ className, children, variant = "default", pixelScrollbar, ...props }, ref) => {
    const isPixel = variant === "pixel";

    return (
      <div
        ref={ref}
        className={cn(
          "relative overflow-auto",
          // Pixel-style scrollbar
          pixelScrollbar && [
            // Scrollbar styling using CSS custom properties
            "[&::-webkit-scrollbar]:w-2",
            "[&::-webkit-scrollbar]:h-2",
            "[&::-webkit-scrollbar-track]:bg-[var(--background)]",
            "[&::-webkit-scrollbar-thumb]:bg-[var(--foreground-muted)]/50",
            "[&::-webkit-scrollbar-thumb]:border",
            "[&::-webkit-scrollbar-thumb]:border-[var(--foreground-muted)]/30",
            "[&::-webkit-scrollbar-thumb:hover]:bg-[var(--foreground-muted)]/70",
            "[&::-webkit-scrollbar-corner]:bg-[var(--background)]",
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
