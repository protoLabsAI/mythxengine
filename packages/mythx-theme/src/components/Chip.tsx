/**
 * Chip — dismissible tag. Same theme-token palette as `Badge`, plus an
 * optional dismiss button (×) that is fully keyboard operable: Enter/Space
 * activate it natively, and Delete/Backspace dismiss as well, matching the
 * common chip-editing idiom.
 *
 * @example
 * <Chip>ranger</Chip>
 * <Chip variant="warning" onDismiss={() => removeTag("cursed")}>cursed</Chip>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Icon } from "./Icon.js";

const chipVariantClasses = {
  default:
    "border-[color-mix(in_srgb,var(--accent)_50%,transparent)] bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] text-[var(--accent)]",
  secondary:
    "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] bg-[var(--surface)] text-[var(--foreground-secondary)]",
  success:
    "border-[color-mix(in_srgb,var(--success)_50%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] text-[var(--success)]",
  warning:
    "border-[color-mix(in_srgb,var(--warning)_50%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] text-[var(--warning)]",
  error:
    "border-[color-mix(in_srgb,var(--error)_50%,transparent)] bg-[color-mix(in_srgb,var(--error)_10%,transparent)] text-[var(--error)]",
  info: "border-[color-mix(in_srgb,var(--info)_50%,transparent)] bg-[color-mix(in_srgb,var(--info)_10%,transparent)] text-[var(--info)]",
  outline:
    "border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)] bg-transparent text-[var(--foreground)]",
} as const;

export type ChipVariant = keyof typeof chipVariantClasses;

export interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Chip variant — matches the Badge palette. */
  variant?: ChipVariant;
  /** Size variant. */
  size?: "sm" | "default";
  /** Apply pixel font styling. */
  pixelFont?: boolean;
  /** When set, renders a dismiss (×) button that calls this handler. */
  onDismiss?: () => void;
  /** Accessible label for the dismiss button. Default "Remove". */
  dismissLabel?: string;
  /** Disable the dismiss button. */
  disabled?: boolean;
}

export const Chip = React.forwardRef<HTMLSpanElement, ChipProps>(
  (
    {
      className,
      variant = "default",
      size = "default",
      pixelFont = true,
      onDismiss,
      dismissLabel = "Remove",
      disabled = false,
      children,
      ...props
    },
    ref
  ) => (
    <span
      ref={ref}
      className={cn(
        "inline-flex items-center gap-1 rounded-none border-pixel font-medium",
        size === "sm" && "px-1.5 py-0.5 text-[length:var(--typo-label,11px)]",
        size === "default" && "px-2 py-0.5 text-[length:var(--typo-label,11px)]",
        chipVariantClasses[variant],
        pixelFont && "font-pixel uppercase tracking-wider",
        disabled && "opacity-50",
        className
      )}
      {...props}
    >
      {children}
      {onDismiss && (
        <button
          type="button"
          aria-label={dismissLabel}
          disabled={disabled}
          onClick={onDismiss}
          onKeyDown={(e) => {
            if (e.key === "Delete" || e.key === "Backspace") {
              e.preventDefault();
              onDismiss();
            }
          }}
          className={cn(
            "-mr-0.5 inline-flex items-center justify-center rounded-none p-0.5",
            "text-current opacity-70 hover:opacity-100",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
            "disabled:pointer-events-none",
            "transition-opacity duration-100 [transition-timing-function:steps(1,end)]"
          )}
        >
          <Icon name="ui-close" size="xs" aria-hidden />
        </button>
      )}
    </span>
  )
);
Chip.displayName = "Chip";
