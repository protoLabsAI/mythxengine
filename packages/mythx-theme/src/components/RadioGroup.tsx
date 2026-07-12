/**
 * RadioGroup — accessible radio group with pixel radio glyphs.
 *
 * Follows the WAI-ARIA radio-group pattern: roving tabindex (one tab stop
 * for the whole group), arrow keys move focus AND select, Home/End jump to
 * the edges, disabled options are skipped. Works controlled (`value` +
 * `onValueChange`) or uncontrolled (`defaultValue`). The radio glyph is a
 * square-in-square — this is a pixel system, no circles.
 *
 * @example
 * <RadioGroup
 *   aria-label="Difficulty"
 *   defaultValue="risky"
 *   options={[
 *     { value: "controlled", label: "Controlled" },
 *     { value: "risky", label: "Risky", description: "Standard stakes" },
 *     { value: "desperate", label: "Desperate" },
 *   ]}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface RadioOption {
  value: string;
  label: string;
  /** Muted supporting line under the label. */
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onChange" | "children"
> {
  options: RadioOption[];
  /** Controlled selected value. */
  value?: string;
  /** Initial selection when uncontrolled. */
  defaultValue?: string;
  /** Called with the newly selected value. */
  onValueChange?: (value: string) => void;
  /** Layout direction. Default "vertical". */
  orientation?: "vertical" | "horizontal";
  /** Disable the whole group. */
  disabled?: boolean;
  /** Apply the pixel font to option labels. */
  pixelFont?: boolean;
}

export const RadioGroup = React.forwardRef<HTMLDivElement, RadioGroupProps>(
  (
    {
      className,
      options,
      value,
      defaultValue,
      onValueChange,
      orientation = "vertical",
      disabled = false,
      pixelFont = false,
      ...props
    },
    ref
  ) => {
    const [internalValue, setInternalValue] = React.useState(defaultValue);
    const isControlled = value !== undefined;
    const selected = isControlled ? value : internalValue;
    const itemRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());

    const enabledOptions = options.filter((o) => !o.disabled && !disabled);

    const select = (next: string, focus = false) => {
      if (!isControlled) setInternalValue(next);
      onValueChange?.(next);
      if (focus) itemRefs.current.get(next)?.focus();
    };

    const move = (fromValue: string, delta: 1 | -1) => {
      const index = enabledOptions.findIndex((o) => o.value === fromValue);
      if (index === -1 || enabledOptions.length === 0) return;
      const next = enabledOptions[(index + delta + enabledOptions.length) % enabledOptions.length];
      if (next) select(next.value, true);
    };

    const handleKeyDown = (e: React.KeyboardEvent, optionValue: string) => {
      switch (e.key) {
        case "ArrowDown":
        case "ArrowRight":
          e.preventDefault();
          move(optionValue, 1);
          break;
        case "ArrowUp":
        case "ArrowLeft":
          e.preventDefault();
          move(optionValue, -1);
          break;
        case "Home": {
          e.preventDefault();
          const first = enabledOptions[0];
          if (first) select(first.value, true);
          break;
        }
        case "End": {
          e.preventDefault();
          const last = enabledOptions[enabledOptions.length - 1];
          if (last) select(last.value, true);
          break;
        }
        case " ":
        case "Enter":
          e.preventDefault();
          select(optionValue);
          break;
      }
    };

    // Roving tabindex: the selected option is the tab stop; if nothing is
    // selected yet, the first enabled option takes it.
    const tabStop =
      enabledOptions.find((o) => o.value === selected)?.value ?? enabledOptions[0]?.value;

    return (
      <div
        ref={ref}
        role="radiogroup"
        aria-orientation={orientation}
        aria-disabled={disabled || undefined}
        className={cn(
          "flex gap-2",
          orientation === "vertical" ? "flex-col" : "flex-row flex-wrap gap-x-4",
          className
        )}
        {...props}
      >
        {options.map((option) => {
          const isSelected = selected === option.value;
          const isDisabled = disabled || option.disabled;
          return (
            <button
              key={option.value}
              ref={(el) => {
                if (el) itemRefs.current.set(option.value, el);
                else itemRefs.current.delete(option.value);
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={isDisabled}
              tabIndex={!isDisabled && option.value === tabStop ? 0 : -1}
              onClick={() => !isDisabled && select(option.value)}
              onKeyDown={(e) => !isDisabled && handleKeyDown(e, option.value)}
              className={cn(
                "group inline-flex items-start gap-2.5 rounded-none text-left",
                isDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-none border-pixel",
                  "transition-colors duration-150 [transition-timing-function:steps(1,end)]",
                  isSelected
                    ? "border-[var(--primary)]"
                    : "border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)]",
                  !isDisabled && "group-hover:border-[var(--primary)]",
                  "bg-[var(--surface)]"
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 rounded-none",
                    isSelected ? "bg-[var(--primary)]" : "bg-transparent"
                  )}
                />
              </span>
              <span className="flex min-w-0 flex-col">
                <span
                  className={cn(
                    "select-none text-[length:var(--typo-body,14px)] text-[var(--foreground)]",
                    pixelFont &&
                      "font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider"
                  )}
                >
                  {option.label}
                </span>
                {option.description && (
                  <span className="text-[length:var(--typo-label,11px)] text-[var(--foreground-muted)]">
                    {option.description}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    );
  }
);
RadioGroup.displayName = "RadioGroup";
