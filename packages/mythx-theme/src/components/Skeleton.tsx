/**
 * Skeleton — placeholder block with a stepped shimmer.
 *
 * Uses CSS animation with step-based timing to match the rest of the
 * library's retro aesthetic — no smooth gradients. Works as a generic
 * shape primitive (`<Skeleton className="h-4 w-32" />`) or via the
 * convenience `circle` / `text` props.
 *
 * Respects `prefers-reduced-motion` (the global rule in `dist/styles.css`
 * disables long-running animations).
 *
 * @example
 * <Skeleton className="h-6 w-48" />
 * <Skeleton circle className="h-12 w-12" />
 * <SkeletonText lines={3} />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Render a square -> circle helper. */
  circle?: boolean;
  /** Mimic a single line of text — sets a sensible default height. */
  text?: boolean;
}

export const Skeleton = React.forwardRef<HTMLDivElement, SkeletonProps>(
  ({ className, circle = false, text = false, ...props }, ref) => (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn(
        "block bg-[color-mix(in_srgb,var(--foreground-muted)_25%,transparent)]",
        "relative overflow-hidden",
        "animate-[glyphkit-skeleton-pulse_900ms_steps(4,end)_infinite]",
        circle ? "rounded-full" : "rounded-none",
        text && "h-[1em]",
        className
      )}
      {...props}
    />
  )
);
Skeleton.displayName = "Skeleton";

export interface SkeletonTextProps extends Omit<SkeletonProps, "text" | "circle"> {
  /** Number of lines to render. Default 3. */
  lines?: number;
  /** Spacing between lines (Tailwind class fragment). Default `gap-2`. */
  gap?: string;
}

/**
 * SkeletonText — convenience wrapper that renders N stacked skeleton bars
 * of varying widths so the placeholder reads as a paragraph.
 */
export function SkeletonText({ lines = 3, gap = "gap-2", className, ...props }: SkeletonTextProps) {
  const widths = ["w-full", "w-11/12", "w-5/6", "w-4/5", "w-3/4"];
  return (
    <div className={cn("flex flex-col", gap, className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} text className={widths[i % widths.length]} {...props} />
      ))}
    </div>
  );
}
