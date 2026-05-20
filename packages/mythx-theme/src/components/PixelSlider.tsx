"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface PixelSliderProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "type"
> {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange?: (value: number) => void;
  /** Render the current value alongside the slider. */
  showValue?: boolean;
  /** Custom formatter for the displayed value. */
  formatValue?: (value: number) => string;
  /** Label rendered above the slider. */
  label?: string;
  pixelFont?: boolean;
}

export const PixelSlider = React.forwardRef<HTMLInputElement, PixelSliderProps>(
  (
    {
      className,
      value,
      min = 0,
      max = 100,
      step = 1,
      onChange,
      disabled,
      showValue = false,
      formatValue,
      label,
      pixelFont = false,
      id,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const percentage = ((value - min) / (max - min)) * 100;
    const displayValue = formatValue ? formatValue(value) : String(value);

    return (
      <div className={cn("flex flex-col gap-1", className)}>
        {label && (
          <label
            htmlFor={inputId}
            className={cn(
              "text-[length:var(--typo-body,14px)] text-[var(--foreground-secondary)]",
              pixelFont &&
                "font-pixel uppercase tracking-wider text-[length:var(--typo-label,11px)]"
            )}
          >
            {label}
          </label>
        )}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 h-4">
            <div
              className={cn(
                "absolute inset-0",
                "bg-[var(--surface)] border-pixel border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
                "rounded-none"
              )}
            />
            <div
              className={cn(
                "absolute top-0 left-0 h-full",
                "bg-[var(--primary)] border-pixel border-[var(--primary)]",
                "rounded-none",
                "transition-[width] duration-100 [transition-timing-function:steps(10,end)]"
              )}
              style={{ width: `${percentage}%` }}
            />
            <input
              ref={ref}
              id={inputId}
              type="range"
              value={value}
              min={min}
              max={max}
              step={step}
              disabled={disabled}
              onChange={(e) => onChange?.(parseFloat(e.target.value))}
              className={cn(
                "absolute inset-0 w-full h-full opacity-0 cursor-pointer",
                "disabled:cursor-not-allowed"
              )}
              {...props}
            />
            <div
              className={cn(
                "absolute top-1/2 -translate-y-1/2",
                "w-3 h-5",
                "bg-[var(--accent)] border-pixel border-[var(--foreground)]",
                "rounded-none pointer-events-none",
                "transition-[left] duration-100 [transition-timing-function:steps(10,end)]",
                disabled && "opacity-50"
              )}
              style={{ left: `calc(${percentage}% - 6px)` }}
            />
          </div>
          {showValue && (
            <span
              className={cn(
                "min-w-[3ch] text-right text-[length:var(--typo-body,14px)]",
                "text-[var(--foreground)]",
                pixelFont && "font-pixel text-[length:var(--typo-body,14px)]"
              )}
            >
              {displayValue}
            </span>
          )}
        </div>
      </div>
    );
  }
);
PixelSlider.displayName = "PixelSlider";
