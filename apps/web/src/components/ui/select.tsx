"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  /** Apply pixel font to select text */
  pixelFont?: boolean;
  /** Variant style */
  variant?: "default" | "pixel";
}

/**
 * Select component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Supports pixel-perfect design patterns with retro aesthetic.
 *
 * @example
 * ```tsx
 * // Default themed select
 * <Select>
 *   <option value="fighter">Fighter</option>
 *   <option value="rogue">Rogue</option>
 * </Select>
 *
 * // Pixel-style retro select
 * <Select variant="pixel" pixelFont>
 *   <option value="fighter">FIGHTER</option>
 *   <option value="rogue">ROGUE</option>
 * </Select>
 * ```
 */
const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, variant = "default", pixelFont, children, ...props }, ref) => {
    const isPixel = variant === "pixel";

    return (
      <select
        className={cn(
          // Layout
          "flex h-9 w-full px-3 py-1 text-[length:var(--typo-body)]",
          // Pixel-perfect: no border-radius, 2px borders
          isPixel ? "rounded-none border-2" : "rounded-md border",
          // Colors using CSS variables for theming
          "bg-[var(--surface)] text-[var(--foreground)]",
          "border-[var(--foreground-muted)]/30",
          // Custom arrow styling
          "appearance-none bg-no-repeat bg-right",
          "pr-8",
          // Arrow SVG using currentColor
          "[background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")]",
          "[background-position:right_0.5rem_center]",
          // Transitions
          "transition-none cursor-pointer",
          // Focus state using theme accent
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
          "focus-visible:border-[var(--accent)]",
          // Disabled state
          "disabled:cursor-not-allowed disabled:opacity-50",
          // Pixel font if requested
          pixelFont && "font-pixel tracking-wider",
          className
        )}
        ref={ref}
        {...props}
      >
        {children}
      </select>
    );
  }
);
Select.displayName = "Select";

export { Select };
