/**
 * Switch — pixel toggle switch. Works controlled (`checked` +
 * `onCheckedChange`) or uncontrolled (`defaultChecked`). Renders a real
 * `<button role="switch">`, so Space/Enter toggle natively and focus rings
 * come from the baseline stylesheet.
 *
 * @example
 * <Switch label="Scanlines" defaultChecked />
 * <Switch checked={enabled} onCheckedChange={setEnabled} label="Auto-save" />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

const switchSizes = {
  sm: {
    track: "h-4 w-8",
    thumb: "h-2 w-2",
    translate: "translate-x-4",
    text: "text-[length:var(--typo-label,11px)]",
  },
  md: {
    track: "h-5 w-10",
    thumb: "h-3 w-3",
    translate: "translate-x-5",
    text: "text-[length:var(--typo-body,14px)]",
  },
  lg: {
    track: "h-6 w-12",
    thumb: "h-4 w-4",
    translate: "translate-x-6",
    text: "text-[length:var(--typo-title,16px)]",
  },
} as const;

export type SwitchSize = keyof typeof switchSizes;

export interface SwitchProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "onChange" | "children"
> {
  /** Controlled checked state. */
  checked?: boolean;
  /** Initial state when uncontrolled. */
  defaultChecked?: boolean;
  /** Called with the next state on toggle. */
  onCheckedChange?: (checked: boolean) => void;
  /** Optional label rendered next to the switch. */
  label?: string;
  /** Apply the pixel font to the label. */
  pixelFont?: boolean;
  /** Size variant. Default "md". */
  size?: SwitchSize;
}

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  (
    {
      className,
      checked,
      defaultChecked = false,
      onCheckedChange,
      label,
      pixelFont = false,
      size = "md",
      disabled,
      onClick,
      id,
      ...props
    },
    ref
  ) => {
    const [internalChecked, setInternalChecked] = React.useState(defaultChecked);
    const isControlled = checked !== undefined;
    const isChecked = isControlled ? checked : internalChecked;
    const generatedId = React.useId();
    const switchId = id ?? generatedId;
    const sizes = switchSizes[size];

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      if (e.defaultPrevented || disabled) return;
      if (!isControlled) setInternalChecked(!isChecked);
      onCheckedChange?.(!isChecked);
    };

    const control = (
      <button
        ref={ref}
        id={switchId}
        type="button"
        role="switch"
        aria-checked={isChecked}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          "relative inline-flex flex-shrink-0 items-center rounded-none border-pixel px-0.5",
          "transition-colors duration-150 [transition-timing-function:steps(1,end)]",
          sizes.track,
          isChecked
            ? "border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_35%,transparent)]"
            : "border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)] bg-[var(--surface)]",
          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
          !disabled && !isChecked && "hover:border-[var(--primary)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
          !label && className
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          className={cn(
            "block rounded-none",
            "transition-transform duration-150 [transition-timing-function:steps(3,end)]",
            sizes.thumb,
            isChecked
              ? cn("bg-[var(--primary)]", sizes.translate)
              : "translate-x-0 bg-[var(--foreground-muted)]"
          )}
        />
      </button>
    );

    if (!label) return control;

    return (
      <label
        htmlFor={switchId}
        className={cn(
          "inline-flex items-center gap-2.5",
          disabled ? "cursor-not-allowed" : "cursor-pointer",
          className
        )}
      >
        {control}
        <span
          className={cn(
            sizes.text,
            "select-none text-[var(--foreground)]",
            disabled && "opacity-50",
            pixelFont && "font-pixel uppercase tracking-wider"
          )}
        >
          {label}
        </span>
      </label>
    );
  }
);
Switch.displayName = "Switch";
