"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SeparatorProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Orientation of the separator */
  orientation?: "horizontal" | "vertical";
  /** Whether the separator is decorative */
  decorative?: boolean;
}

/**
 * Separator component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Pixel-perfect with 2px thickness for retro aesthetic.
 *
 * @example
 * ```tsx
 * // Horizontal separator
 * <Separator />
 *
 * // Vertical separator
 * <Separator orientation="vertical" className="h-8" />
 * ```
 */
const Separator = React.forwardRef<HTMLDivElement, SeparatorProps>(
  (
    { className, orientation = "horizontal", decorative = true, ...props },
    ref
  ) => (
    <div
      ref={ref}
      role={decorative ? "none" : "separator"}
      aria-orientation={decorative ? undefined : orientation}
      className={cn(
        "shrink-0 bg-[var(--foreground-muted)]/30",
        // Pixel-perfect: 2px thickness
        orientation === "horizontal" ? "h-[2px] w-full" : "h-full w-[2px]",
        className
      )}
      {...props}
    />
  )
);
Separator.displayName = "Separator";

export { Separator };
