"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface PixelCheckboxProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "type" | "size"
> {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  pixelFont?: boolean;
  size?: "sm" | "md" | "lg";
}

const sizeConfig = {
  sm: {
    box: "w-4 h-4",
    inner: "w-2 h-2",
    text: "text-[length:var(--typo-label,11px)]",
    gap: "gap-2",
  },
  md: {
    box: "w-5 h-5",
    inner: "w-2.5 h-2.5",
    text: "text-[length:var(--typo-body,14px)]",
    gap: "gap-2.5",
  },
  lg: {
    box: "w-6 h-6",
    inner: "w-3 h-3",
    text: "text-[length:var(--typo-title,16px)]",
    gap: "gap-3",
  },
} as const;

export const PixelCheckbox = React.forwardRef<HTMLInputElement, PixelCheckboxProps>(
  (
    { className, checked, onChange, disabled, label, pixelFont = false, size = "md", id, ...props },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const sizes = sizeConfig[size];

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
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.checked)}
          className="sr-only"
          {...props}
        />
        <div
          role="checkbox"
          aria-checked={checked}
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !disabled) {
              e.preventDefault();
              onChange?.(!checked);
            }
          }}
          className={cn(
            sizes.box,
            "relative flex items-center justify-center",
            "border-pixel rounded-none",
            "transition-colors duration-150 [transition-timing-function:steps(1,end)]",
            checked
              ? "bg-[var(--surface)] border-[var(--primary)]"
              : "bg-[var(--surface)] border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)]",
            !disabled && "hover:border-[var(--primary)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]"
          )}
        >
          <div
            className={cn(
              sizes.inner,
              "rounded-none transition-all duration-100",
              "[transition-timing-function:steps(4,end)]",
              checked ? "bg-[var(--primary)] scale-100" : "bg-transparent scale-0"
            )}
          />
        </div>
        {label && (
          <span
            className={cn(
              sizes.text,
              "text-[var(--foreground)] select-none",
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
