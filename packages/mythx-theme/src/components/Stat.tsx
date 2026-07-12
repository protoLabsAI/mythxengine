/**
 * Stat — label + pixel-font value + optional delta indicator.
 *
 * Delta direction is derived from the sign: positive renders an up arrow
 * in the success color, negative a down arrow in the error color, zero a
 * flat marker in muted. Pass `deltaLabel` to override the formatted text.
 *
 * @example
 * <Stat label="Gold" value={412} delta={35} />
 * <Stat label="HP" value="17/24" delta={-3} deltaLabel="-3 this fight" />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

const valueSize = {
  sm: "text-[length:var(--typo-body,14px)]",
  default: "text-[length:var(--typo-title,16px)]",
  lg: "text-[length:var(--typo-heading,20px)]",
} as const;

export interface StatProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Stat caption. */
  label: string;
  /** The headline value — rendered in the pixel font. */
  value: React.ReactNode;
  /** Signed change. Positive → up/success, negative → down/error, 0 → flat/muted. */
  delta?: number;
  /** Override the delta text (defaults to a signed number). */
  deltaLabel?: string;
  /** Value font size. Default "default". */
  size?: keyof typeof valueSize;
}

export const Stat = React.forwardRef<HTMLDivElement, StatProps>(
  ({ className, label, value, delta, deltaLabel, size = "default", ...props }, ref) => {
    const hasDelta = delta !== undefined;
    const direction = !hasDelta ? undefined : delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    const arrow = direction === "up" ? "▲" : direction === "down" ? "▼" : "◆";
    const deltaText = deltaLabel ?? (delta !== undefined && delta > 0 ? `+${delta}` : `${delta}`);

    return (
      <div ref={ref} className={cn("inline-flex flex-col gap-1", className)} {...props}>
        <span className="font-pixel text-[length:var(--typo-label,11px)] uppercase tracking-wider text-[var(--foreground-muted)]">
          {label}
        </span>
        <span className={cn("font-pixel text-[var(--foreground)]", valueSize[size])}>{value}</span>
        {hasDelta && (
          <span
            aria-label={
              direction === "flat" ? `no change` : `${direction} ${deltaLabel ?? Math.abs(delta)}`
            }
            className={cn(
              "inline-flex items-center gap-1 font-pixel text-[length:var(--typo-label,11px)] tracking-wider",
              direction === "up" && "text-[var(--success)]",
              direction === "down" && "text-[var(--error)]",
              direction === "flat" && "text-[var(--foreground-muted)]"
            )}
          >
            <span aria-hidden="true">{arrow}</span>
            {deltaText}
          </span>
        )}
      </div>
    );
  }
);
Stat.displayName = "Stat";
