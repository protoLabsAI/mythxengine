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
        size === "sm" && "px-1.5 py-0.5 text-[length:var(--typo-label)]",
        size === "default" && "px-2 py-0.5 text-[length:var(--typo-label)]",
        size === "lg" && "px-2.5 py-1 text-[length:var(--typo-body)]",
        // Color variants using CSS variables
        variant === "default" && [
          "border-[var(--accent)]/50 bg-[var(--accent)]/10 text-[var(--accent)]",
        ],
        variant === "secondary" && [
          "border-[var(--foreground-muted)]/30 bg-[var(--surface)] text-[var(--foreground-secondary)]",
        ],
        variant === "success" && [
          "border-[var(--success)]/50 bg-[var(--success)]/10 text-[var(--success)]",
        ],
        variant === "warning" && [
          "border-[var(--warning)]/50 bg-[var(--warning)]/10 text-[var(--warning)]",
        ],
        variant === "error" && [
          "border-[var(--error)]/50 bg-[var(--error)]/10 text-[var(--error)]",
        ],
        variant === "info" && ["border-[var(--info)]/50 bg-[var(--info)]/10 text-[var(--info)]"],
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
