"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  /** Apply pixel font styling */
  pixelFont?: boolean;
  /** Show required indicator */
  required?: boolean;
  /** Visual variant */
  variant?: "default" | "pixel";
}

/**
 * Label component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Supports pixel-perfect design patterns with retro aesthetic.
 *
 * @example
 * ```tsx
 * // Default label
 * <Label htmlFor="name">Character Name</Label>
 *
 * // Pixel-style retro label
 * <Label variant="pixel" pixelFont required>
 *   PLAYER NAME
 * </Label>
 * ```
 */
const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, children, pixelFont, required, variant = "default", ...props }, ref) => {
    const isPixel = variant === "pixel";

    return (
      <label
        ref={ref}
        className={cn(
          "text-[length:var(--typo-body)] font-medium leading-none",
          "text-[var(--foreground-secondary)]",
          "peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
          // Pixel variant
          (isPixel || pixelFont) &&
            "font-pixel uppercase tracking-wider text-[length:var(--typo-label)]",
          className
        )}
        {...props}
      >
        {children}
        {required && (
          <span className="ml-1 text-[var(--error)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
    );
  }
);
Label.displayName = "Label";

export { Label };
