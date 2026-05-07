import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Apply pixel font to input text */
  pixelFont?: boolean;
  /** Variant style */
  variant?: "default" | "pixel";
}

/**
 * Input component with GlyphKit pixel-perfect theming
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Supports pixel-perfect design patterns with retro aesthetic.
 *
 * @example
 * ```tsx
 * // Default themed input
 * <Input placeholder="Enter text..." />
 *
 * // Pixel-style retro input
 * <Input variant="pixel" pixelFont placeholder="ENTER NAME" />
 * ```
 */
const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, variant = "default", pixelFont, ...props }, ref) => {
    const isPixel = variant === "pixel";

    return (
      <input
        type={type}
        className={cn(
          // Layout
          "flex h-9 w-full px-3 py-1 text-[length:var(--typo-body)]",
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
          // File input styling
          "file:border-0 file:bg-transparent file:text-[length:var(--typo-body)] file:font-medium file:text-[var(--foreground)]",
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
Input.displayName = "Input";

export { Input };
