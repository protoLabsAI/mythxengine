"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface PixelCheckboxProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "type" | "size"
> {
  /** Checked state */
  checked: boolean;
  /** Callback when checked state changes */
  onChange?: (checked: boolean) => void;
  /** Label text */
  label?: string;
  /** Apply pixel font to label */
  pixelFont?: boolean;
  /** Size variant */
  size?: "sm" | "md" | "lg";
}

/**
 * PixelCheckbox - Pixel-perfect checkbox component
 *
 * A retro-styled square checkbox with inner fill (not checkmark).
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 *
 * @example
 * ```tsx
 * // Basic checkbox
 * <PixelCheckbox checked={enabled} onChange={setEnabled} />
 *
 * // With label
 * <PixelCheckbox
 *   checked={soundEnabled}
 *   onChange={setSoundEnabled}
 *   label="Enable sound effects"
 *   pixelFont
 * />
 *
 * // Different sizes
 * <PixelCheckbox checked size="sm" label="Small" />
 * <PixelCheckbox checked size="md" label="Medium" />
 * <PixelCheckbox checked size="lg" label="Large" />
 * ```
 */
const PixelCheckbox = React.forwardRef<HTMLInputElement, PixelCheckboxProps>(
  (
    { className, checked, onChange, disabled, label, pixelFont = false, size = "md", id, ...props },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;

    const sizeConfig = {
      sm: {
        box: "w-4 h-4",
        inner: "w-2 h-2",
        text: "text-[length:var(--typo-label)]",
        gap: "gap-2",
      },
      md: {
        box: "w-5 h-5",
        inner: "w-2.5 h-2.5",
        text: "text-[length:var(--typo-body)]",
        gap: "gap-2.5",
      },
      lg: {
        box: "w-6 h-6",
        inner: "w-3 h-3",
        text: "text-[length:var(--typo-title)]",
        gap: "gap-3",
      },
    };

    const sizes = sizeConfig[size];

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange?.(e.target.checked);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!disabled) {
          onChange?.(!checked);
        }
      }
    };

    return (
      <label
        htmlFor={inputId}
        className={cn(
          "inline-flex items-center",
          sizes.gap,
          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
          className
        )}
      >
        {/* Hidden native checkbox */}
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={handleChange}
          className="sr-only"
          {...props}
        />

        {/* Custom checkbox visual */}
        <div
          role="checkbox"
          aria-checked={checked}
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          onKeyDown={handleKeyDown}
          className={cn(
            sizes.box,
            "relative flex items-center justify-center",
            "border-2 rounded-none",
            "transition-colors duration-150 [transition-timing-function:steps(1,end)]",
            checked
              ? "bg-[var(--surface)] border-[var(--primary)]"
              : "bg-[var(--surface)] border-[var(--foreground-muted)]/50",
            !disabled && "hover:border-[var(--primary)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]"
          )}
        >
          {/* Inner fill (not checkmark) */}
          <div
            className={cn(
              sizes.inner,
              "rounded-none",
              "transition-all duration-100",
              "[transition-timing-function:steps(4,end)]",
              checked ? "bg-[var(--primary)] scale-100" : "bg-transparent scale-0"
            )}
          />
        </div>

        {/* Label text */}
        {label && (
          <span
            className={cn(
              sizes.text,
              "text-[var(--foreground)]",
              "select-none",
              pixelFont && "font-pixel uppercase tracking-wider"
            )}
          >
            {label}
          </span>
        )}
      </label>
    );
  }
);
PixelCheckbox.displayName = "PixelCheckbox";

export { PixelCheckbox };
