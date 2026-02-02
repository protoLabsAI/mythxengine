import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>

/**
 * Input component with GlyphKit theming support
 *
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 * Follows pixel-perfect design patterns with proper focus states.
 */
const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          // Layout
          "flex h-9 w-full rounded-md px-3 py-1 text-sm",
          // Colors using CSS variables for theming
          "bg-[var(--surface)] text-[var(--foreground)]",
          "border border-[var(--foreground-muted)]/30",
          "placeholder:text-[var(--foreground-muted)]",
          // Shadows and transitions
          "shadow-sm transition-colors",
          // Focus state using theme accent
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
          "focus-visible:border-[var(--accent)]",
          // File input styling
          "file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-[var(--foreground)]",
          // Disabled state
          "disabled:cursor-not-allowed disabled:opacity-50",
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
