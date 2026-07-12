/**
 * Spinner — static pixel spinner.
 *
 * A square that rotates via the generator's `.animate-pixel-spin`
 * utility (the same stepped `pixel-spin` keyframe the app surface
 * ships), so it "ticks" like a retro loader instead of sweeping
 * smoothly. Pure CSS — no motion runtime, honors the global
 * `prefers-reduced-motion` rule from the baseline stylesheet.
 *
 * @example
 * <Spinner />
 * <Spinner size="lg" variant="accent" label="Summoning" />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

const spinnerSize = {
  sm: "h-4 w-4",
  default: "h-6 w-6",
  lg: "h-8 w-8",
  xl: "h-12 w-12",
} as const;

export type SpinnerSize = keyof typeof spinnerSize;

const spinnerColor = {
  default: "border-[color-mix(in_srgb,var(--primary)_25%,transparent)] border-t-[var(--primary)]",
  accent: "border-[color-mix(in_srgb,var(--accent)_25%,transparent)] border-t-[var(--accent)]",
  muted:
    "border-[color-mix(in_srgb,var(--foreground-muted)_25%,transparent)] border-t-[var(--foreground-muted)]",
} as const;

export type SpinnerVariant = keyof typeof spinnerColor;

export interface SpinnerProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Spinner box size. */
  size?: SpinnerSize;
  /** Color treatment. */
  variant?: SpinnerVariant;
  /** Accessible label. Default "Loading". */
  label?: string;
}

export const Spinner = React.forwardRef<HTMLDivElement, SpinnerProps>(
  ({ className, size = "default", variant = "default", label = "Loading", ...props }, ref) => (
    <div
      ref={ref}
      role="status"
      aria-label={label}
      className={cn("inline-flex items-center justify-center", className)}
      {...props}
    >
      <div
        aria-hidden="true"
        className={cn(
          "rounded-none border-pixel",
          "animate-pixel-spin",
          spinnerSize[size],
          spinnerColor[variant]
        )}
      />
    </div>
  )
);
Spinner.displayName = "Spinner";
