"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Badge variant */
  variant?: "default" | "secondary" | "success" | "warning" | "error" | "info" | "outline";
  /** Size variant */
  size?: "sm" | "default" | "lg";
  /** Apply pixel font styling */
  pixelFont?: boolean;
}

/**
 * Badge component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Supports pixel-perfect design patterns with retro aesthetic.
 *
 * @example
 * ```tsx
 * // Default badge
 * <Badge>Level 5</Badge>
 *
 * // Status badges
 * <Badge variant="success">Active</Badge>
 * <Badge variant="error">Dead</Badge>
 * <Badge variant="warning">Bloodied</Badge>
 *
 * // Pixel-style retro badge
 * <Badge variant="secondary" pixelFont>ROGUE</Badge>
 * ```
 */
function Badge({
  className,
  variant = "default",
  size = "default",
  pixelFont = true,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        // Base styles - pixel-perfect with no border-radius
        "inline-flex items-center rounded-none border-2 font-medium",
        // Size variants
        size === "sm" && "px-1.5 py-0.5 text-[10px]",
        size === "default" && "px-2 py-0.5 text-xs",
        size === "lg" && "px-2.5 py-1 text-sm",
        // Color variants using CSS variables
        variant === "default" && [
          "border-[var(--accent)]/50 bg-[var(--accent)]/10 text-[var(--accent)]",
        ],
        variant === "secondary" && [
          "border-[var(--foreground-muted)]/30 bg-[var(--surface)] text-[var(--foreground-secondary)]",
        ],
        variant === "success" && [
          "border-green-500/50 bg-green-500/10 text-green-400",
        ],
        variant === "warning" && [
          "border-amber-500/50 bg-amber-500/10 text-amber-400",
        ],
        variant === "error" && [
          "border-red-500/50 bg-red-500/10 text-red-400",
        ],
        variant === "info" && [
          "border-blue-500/50 bg-blue-500/10 text-blue-400",
        ],
        variant === "outline" && [
          "border-[var(--foreground-muted)]/50 bg-transparent text-[var(--foreground)]",
        ],
        // Pixel font
        pixelFont && "font-pixel uppercase tracking-wider",
        className
      )}
      {...props}
    />
  );
}

export { Badge };
