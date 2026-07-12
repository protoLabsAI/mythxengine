/**
 * Toggle — pressed-state button (`aria-pressed`). Works controlled
 * (`pressed` + `onPressedChange`) or uncontrolled (`defaultPressed`).
 * Pressed state reads as a pushed-in pixel key: inset shadow, primary
 * border, elevated surface.
 *
 * @example
 * <Toggle defaultPressed>Grid</Toggle>
 * <Toggle pressed={muted} onPressedChange={setMuted} aria-label="Mute" size="sm">🔇</Toggle>
 */

"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/cn.js";

const toggleClassVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-none",
    "text-[length:var(--typo-body,14px)] font-medium text-[var(--foreground)]",
    "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--surface-elevated)]",
    "aria-pressed:text-[var(--primary)] aria-pressed:shadow-pixel-inset",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "border-pixel border-transparent hover:bg-[var(--surface)]",
        outline: [
          "border-pixel border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)]",
          "hover:border-[var(--primary)]",
        ].join(" "),
      },
      size: {
        sm: "h-8 px-2 text-[length:var(--typo-label,11px)]",
        default: "h-9 px-3",
        lg: "h-10 px-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ToggleProps
  extends
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange">,
    VariantProps<typeof toggleClassVariants> {
  /** Controlled pressed state. */
  pressed?: boolean;
  /** Initial state when uncontrolled. */
  defaultPressed?: boolean;
  /** Called with the next pressed state. */
  onPressedChange?: (pressed: boolean) => void;
  /** Apply the pixel font to the label. */
  pixelFont?: boolean;
}

export const Toggle = React.forwardRef<HTMLButtonElement, ToggleProps>(
  (
    {
      className,
      variant,
      size,
      pressed,
      defaultPressed = false,
      onPressedChange,
      pixelFont = false,
      onClick,
      disabled,
      ...props
    },
    ref
  ) => {
    const [internalPressed, setInternalPressed] = React.useState(defaultPressed);
    const isControlled = pressed !== undefined;
    const isPressed = isControlled ? pressed : internalPressed;

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      if (e.defaultPrevented || disabled) return;
      if (!isControlled) setInternalPressed(!isPressed);
      onPressedChange?.(!isPressed);
    };

    return (
      <button
        ref={ref}
        type="button"
        aria-pressed={isPressed}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          toggleClassVariants({ variant, size }),
          pixelFont && "font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider",
          className
        )}
        {...props}
      />
    );
  }
);
Toggle.displayName = "Toggle";

export { toggleClassVariants as toggleVariants };
