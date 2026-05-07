"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Apply pixel font to textarea text */
  pixelFont?: boolean;
  /** Variant style */
  variant?: "default" | "pixel";
}

/**
 * Textarea component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Supports pixel-perfect design patterns with retro aesthetic.
 *
 * @example
 * ```tsx
 * // Default themed textarea
 * <Textarea placeholder="Enter description..." />
 *
 * // Pixel-style retro textarea
 * <Textarea variant="pixel" pixelFont placeholder="ENTER BACKSTORY" />
 * ```
 */
const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, variant = "default", pixelFont, ...props }, ref) => {
    const isPixel = variant === "pixel";

    return (
      <textarea
        className={cn(
          // Layout
          "flex min-h-[80px] w-full px-3 py-2 text-[length:var(--typo-body)]",
          // Pixel-perfect: no border-radius, 2px borders
          isPixel ? "rounded-none border-2" : "rounded-md border",
          // Colors using CSS variables for theming
          "bg-[var(--surface)] text-[var(--foreground)]",
          "border-[var(--foreground-muted)]/30",
          "placeholder:text-[var(--foreground-muted)]",
          // Transitions (pixel-art: no smooth transitions)
          "transition-none",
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
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
