"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface PixelSliderProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "type"
> {
  /** Current value */
  value: number;
  /** Minimum value (default: 0) */
  min?: number;
  /** Maximum value (default: 100) */
  max?: number;
  /** Step increment (default: 1) */
  step?: number;
  /** Callback when value changes */
  onChange?: (value: number) => void;
  /** Show value display on right */
  showValue?: boolean;
  /** Custom value formatter */
  formatValue?: (value: number) => string;
  /** Label text above slider */
  label?: string;
  /** Apply pixel font to label and value */
  pixelFont?: boolean;
}

/**
 * PixelSlider - Pixel-perfect range slider component
 *
 * A retro-styled slider with stepped animation and theme support.
 * Uses CSS variables for whitelabel theming across all 5 genre themes.
 *
 * @example
 * ```tsx
 * // Basic slider
 * <PixelSlider value={50} onChange={setValue} />
 *
 * // With label and value display
 * <PixelSlider
 *   value={volume}
 *   onChange={setVolume}
 *   label="Volume"
 *   showValue
 *   pixelFont
 * />
 *
 * // Custom range with formatter
 * <PixelSlider
 *   value={temperature}
 *   min={0}
 *   max={2}
 *   step={0.1}
 *   onChange={setTemperature}
 *   formatValue={(v) => v.toFixed(1)}
 * />
 * ```
 */
const PixelSlider = React.forwardRef<HTMLInputElement, PixelSliderProps>(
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

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = parseFloat(e.target.value);
      onChange?.(newValue);
    };

    return (
      <div className={cn("flex flex-col gap-1", className)}>
        {/* Label */}
        {label && (
          <label
            htmlFor={inputId}
            className={cn(
              "text-[length:var(--typo-body)] text-[var(--foreground-secondary)]",
              pixelFont && "font-pixel uppercase tracking-wider text-[length:var(--typo-label)]"
            )}
          >
            {label}
          </label>
        )}

        <div className="flex items-center gap-3">
          {/* Slider container */}
          <div className="relative flex-1 h-4">
            {/* Track background */}
            <div
              className={cn(
                "absolute inset-0",
                "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
                "rounded-none"
              )}
            />

            {/* Filled track */}
            <div
              className={cn(
                "absolute top-0 left-0 h-full",
                "bg-[var(--primary)]",
                "border-2 border-[var(--primary)]",
                "rounded-none",
                "transition-[width] duration-100",
                // Step animation effect
                "[transition-timing-function:steps(10,end)]"
              )}
              style={{ width: `${percentage}%` }}
            />

            {/* Native range input (invisible but functional) */}
            <input
              ref={ref}
              id={inputId}
              type="range"
              value={value}
              min={min}
              max={max}
              step={step}
              disabled={disabled}
              onChange={handleChange}
              className={cn(
                "absolute inset-0 w-full h-full",
                "opacity-0 cursor-pointer",
                "disabled:cursor-not-allowed"
              )}
              {...props}
            />

            {/* Thumb indicator */}
            <div
              className={cn(
                "absolute top-1/2 -translate-y-1/2",
                "w-3 h-5",
                "bg-[var(--accent)] border-2 border-[var(--foreground)]",
                "rounded-none",
                "pointer-events-none",
                "transition-[left] duration-100",
                "[transition-timing-function:steps(10,end)]",
                disabled && "opacity-50"
              )}
              style={{ left: `calc(${percentage}% - 6px)` }}
            />
          </div>

          {/* Value display */}
          {showValue && (
            <span
              className={cn(
                "min-w-[3ch] text-right text-[length:var(--typo-body)]",
                "text-[var(--foreground)]",
                pixelFont && "font-pixel text-[length:var(--typo-body)]"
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

export { PixelSlider };
