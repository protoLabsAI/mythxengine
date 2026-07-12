/**
 * Progress — static progress bar (determinate + indeterminate) with an
 * optional pixel-segment mode.
 *
 * Framer-free port of the `PixelStatusBar` / `PixelSegmentBar` ideas from
 * the `/motion` subpath and the hand-rolled HP/stress bars on the frame
 * surface (`apps/web/src/components/frame/PartyPanel.tsx`) — the fill uses
 * a stepped CSS width transition, the indeterminate sweep and segment
 * pulses run on generator keyframes, so no motion runtime is needed.
 *
 * @example
 * <Progress value={62} label="HP" showValue />
 * <Progress value={3} max={9} segments={9} variant="error" label="Stress" />
 * <Progress label="Loading" />  // no value → indeterminate sweep
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

const fillColorByVariant = {
  default: "bg-[var(--primary)]",
  accent: "bg-[var(--accent)]",
  success: "bg-[var(--success)]",
  warning: "bg-[var(--warning)]",
  error: "bg-[var(--error)]",
} as const;

export type ProgressVariant = keyof typeof fillColorByVariant;

const trackHeight = {
  sm: "h-1.5",
  default: "h-3",
  lg: "h-5",
} as const;

export interface ProgressProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  /** Current value. Omit for an indeterminate sweep. */
  value?: number;
  /** Maximum value. Default 100. */
  max?: number;
  /** Fill color. Follows the active theme's status tokens. */
  variant?: ProgressVariant;
  /** Track height. */
  size?: keyof typeof trackHeight;
  /** Visible label rendered above the bar (also used as the accessible name). */
  label?: string;
  /** Show the current percentage next to the label (determinate only). */
  showValue?: boolean;
  /** Pixel-segment mode: render N discrete blocks instead of a continuous fill. */
  segments?: number;
}

export const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(
  (
    {
      className,
      value,
      max = 100,
      variant = "default",
      size = "default",
      label,
      showValue = false,
      segments,
      "aria-label": ariaLabel,
      ...props
    },
    ref
  ) => {
    const indeterminate = value === undefined;
    const safeMax = max > 0 ? max : 100;
    const percent = indeterminate ? 0 : Math.min(100, Math.max(0, (value / safeMax) * 100));
    const fillColor = fillColorByVariant[variant];

    const barProps = {
      role: "progressbar" as const,
      "aria-valuemin": 0,
      "aria-valuemax": safeMax,
      ...(indeterminate ? {} : { "aria-valuenow": Math.min(safeMax, Math.max(0, value)) }),
      "aria-label": ariaLabel ?? label,
    };

    let bar: React.ReactNode;
    if (segments && segments > 0) {
      const filledCount = indeterminate ? 0 : Math.round((percent / 100) * segments);
      bar = (
        <div {...barProps} className={cn("flex gap-[2px]", trackHeight[size])}>
          {Array.from({ length: segments }, (_, i) => (
            <div
              key={i}
              className={cn(
                "flex-1 rounded-none border-pixel-thin",
                "border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]",
                i < filledCount
                  ? fillColor
                  : "bg-[color-mix(in_srgb,var(--foreground-muted)_15%,transparent)]",
                indeterminate && "animate-[glyphkit-skeleton-pulse_900ms_steps(4,end)_infinite]"
              )}
            />
          ))}
        </div>
      );
    } else {
      bar = (
        <div
          {...barProps}
          className={cn(
            "relative overflow-hidden rounded-none border-pixel-thin",
            "border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]",
            "bg-[color-mix(in_srgb,var(--foreground-muted)_15%,transparent)]",
            trackHeight[size]
          )}
        >
          <div
            className={cn(
              "h-full rounded-none",
              fillColor,
              indeterminate
                ? "w-[40%] animate-[glyphkit-progress-sweep_1.2s_steps(8,end)_infinite]"
                : "transition-[width] duration-300 [transition-timing-function:steps(6,end)]"
            )}
            style={indeterminate ? undefined : { width: `${percent}%` }}
          />
        </div>
      );
    }

    return (
      <div ref={ref} className={cn("w-full", className)} {...props}>
        {(label || (showValue && !indeterminate)) && (
          <div className="mb-1 flex items-baseline justify-between gap-2">
            {label && (
              <span className="font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider text-[var(--foreground-secondary)]">
                {label}
              </span>
            )}
            {showValue && !indeterminate && (
              <span className="font-pixel text-[length:var(--typo-label,11px)] text-[var(--foreground-muted)]">
                {Math.round(percent)}%
              </span>
            )}
          </div>
        )}
        {bar}
      </div>
    );
  }
);
Progress.displayName = "Progress";
