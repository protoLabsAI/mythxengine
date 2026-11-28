/**
 * SegmentClock — segment-bar and pie displays for situation clocks
 * (FitD-style countdowns and progress tracks).
 *
 * Ported from `apps/web/src/components/game/ClockDisplay.tsx`, with the
 * paused/redacted treatments from the frame surface
 * (`apps/web/src/components/frame/WorldPanel.tsx` + the hidden-clock
 * redaction in `OutcomeCard.tsx` / the frame executor, which serves hidden
 * clocks as `▓▓▓▓▓` with no stage numbers).
 *
 * Framer-free: segments are plain DOM, the doom pulse uses the
 * `animate-pixel-pulse` utility keyframe, and the pie arc animates with a
 * stepped CSS transition.
 *
 * Cost preview (`preview`): the segments a pending choice would fill render
 * dashed in `--warning` (`--error` when the choice runs the clock past
 * `total`) with the same stepped pulse; reduced motion and paused clocks
 * keep the dashed preview static.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";

/** Redacted label served for hidden clocks (matches the frame executor). */
export const REDACTED_CLOCK_LABEL = "▓▓▓▓▓";

export type SegmentClockMode = "countdown" | "progress";
export type SegmentClockVariant = "default" | "compact" | "pie";

export interface SegmentClockProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onClick"> {
  /** Clock name, e.g. "The Ritual Completes". */
  label: string;
  /** Filled segments. */
  filled: number;
  /** Total segments. */
  total: number;
  /**
   * `countdown` — danger track (amber, doom-red when full).
   * `progress` — goal track (info, success when full). Default `countdown`.
   */
  mode?: SegmentClockMode;
  /** Visual variant. Default `default`. */
  variant?: SegmentClockVariant;
  /** Whether to show the label. Default true. */
  showLabel?: boolean;
  /** Paused clocks render dimmed with a ⏸ marker and never pulse. */
  paused?: boolean;
  /**
   * Hidden-clock treatment: label renders as `▓▓▓▓▓`, stage numbers are
   * withheld, segments render unknown — an ominous unnamed advance.
   */
  redacted?: boolean;
  /**
   * Cost preview: the next `preview` segments after `filled` render in an
   * "about to fill" style (dashed `--warning` outline, stepped flash). When
   * filled + preview exceeds `total`, the root sets
   * `data-preview-overflow="true"` and the preview segments render in
   * `--error`. The root carries `data-preview-count`. The flash is static
   * under `prefers-reduced-motion` and on paused clocks. Redacted clocks
   * ignore it. Omit (or pass 0) for a plain clock — markup is unchanged.
   */
  preview?: number;
  /** Doom text (what happens when the clock fills) — shown as a tooltip. */
  doom?: string;
  /**
   * Click handler. When set the clock renders as an accessible control
   * (`role="button"`, focusable, Enter/Space operable); without it the
   * clock is a labelled graphic (`role="img"`). Every variant carries an
   * `aria-label` conveying filled/total (and paused/redacted state).
   */
  onClick?: () => void;
}

function clockColorClass(mode: SegmentClockMode, isComplete: boolean): string {
  if (mode === "countdown") {
    return isComplete ? "text-[var(--error)]" : "text-[var(--warning)]";
  }
  return isComplete ? "text-[var(--success)]" : "text-[var(--info)]";
}

function segmentFillClass(mode: SegmentClockMode): string {
  return mode === "countdown" ? "bg-[var(--warning)]" : "bg-[var(--info)]";
}

/** Border/background classes for a preview segment (dashed, unfilled). */
function previewSegmentClass(overflow: boolean, animate: boolean): string {
  return cn(
    "border-dashed bg-transparent",
    overflow ? "border-[var(--error)]" : "border-[var(--warning)]",
    animate && "animate-pixel-pulse"
  );
}

/** Resolved preview state; `count` 0 means no preview at all. */
interface ClockPreview {
  count: number;
  /** filled + preview > total. */
  overflow: boolean;
  /** Index one past the last visible preview segment. */
  end: number;
  /** Preview segments flash (not reduced motion, not paused). */
  animate: boolean;
}

/** SVG pie/ring form of the clock. */
function PieClock({
  filled,
  total,
  mode,
  redacted,
  preview,
}: {
  filled: number;
  total: number;
  mode: SegmentClockMode;
  redacted: boolean;
  preview: ClockPreview;
}) {
  const percentage = total > 0 ? (filled / total) * 100 : 0;
  const color = mode === "countdown" ? "var(--error)" : "var(--success)";
  // Track derives from the theme surface (falling back to the page
  // background) rather than hardcoded black, so light schemes render a
  // light track instead of a black ring.
  const bgColor =
    mode === "countdown"
      ? "color-mix(in srgb, var(--error) 30%, var(--surface, var(--background)))"
      : "color-mix(in srgb, var(--success) 30%, var(--surface, var(--background)))";

  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const offset = redacted ? circumference : circumference - (percentage / 100) * circumference;

  // Preview arc: a dashed stroke from the filled edge to the preview end.
  // The svg is rotated -90deg, so angle 0 sits at 12 o'clock on screen.
  let previewArc: React.ReactNode = null;
  if (preview.count > 0 && total > 0) {
    const start = Math.max(0, Math.min(filled, total));
    const end = Math.max(start, Math.min(preview.end, total));
    if (end > start) {
      const tau = 2 * Math.PI;
      const a1 = (start / total) * tau;
      // A full-circle arc degenerates; stop just short of the start point.
      const a2 = Math.min((end / total) * tau, a1 + tau - 0.001);
      const x1 = 40 + radius * Math.cos(a1);
      const y1 = 40 + radius * Math.sin(a1);
      const x2 = 40 + radius * Math.cos(a2);
      const y2 = 40 + radius * Math.sin(a2);
      const largeArc = a2 - a1 > Math.PI ? 1 : 0;
      previewArc = (
        <path
          data-preview="true"
          d={`M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`}
          fill="none"
          stroke={preview.overflow ? "var(--error)" : "var(--warning)"}
          strokeWidth="8"
          strokeDasharray="4 3"
          className={cn(preview.animate && "animate-pixel-pulse")}
        />
      );
    }
  }

  return (
    <svg width="80" height="80" viewBox="0 0 80 80" className="-rotate-90 transform">
      <circle cx="40" cy="40" r={radius} fill="none" stroke={bgColor} strokeWidth="8" />
      <circle
        cx="40"
        cy="40"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: "stroke-dashoffset 0.1s steps(4, end)" }}
      />
      {previewArc}
      <text
        x="40"
        y="40"
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--foreground)"
        fontSize="16"
        fontWeight="bold"
        className="rotate-90 transform"
        style={{ transformOrigin: "40px 40px" }}
      >
        {redacted ? "?" : `${filled}/${total}`}
      </text>
    </svg>
  );
}

/**
 * SegmentClock — situation-clock display in three forms: a detailed panel
 * (`default`), an inline pill (`compact`), and an SVG ring (`pie`).
 *
 * @example
 * <SegmentClock label="Ritual" filled={4} total={6} mode="countdown" />
 * <SegmentClock label="hidden" redacted filled={0} total={4} variant="compact" />
 */
export function SegmentClock({
  label,
  filled,
  total,
  mode = "countdown",
  variant = "default",
  showLabel = true,
  paused = false,
  redacted = false,
  doom,
  preview,
  onClick,
  onKeyDown,
  className,
  ...props
}: SegmentClockProps) {
  const isComplete = !redacted && filled >= total;
  const shouldPulse = isComplete && mode === "countdown" && !paused;
  const displayLabel = redacted ? REDACTED_CLOCK_LABEL : `${label}${paused ? " ⏸" : ""}`;
  const labelColor = redacted
    ? "text-[var(--foreground-muted)]"
    : clockColorClass(mode, isComplete);
  const title = redacted ? undefined : doom;
  const shouldReduceMotion = useReducedMotion();

  // Cost preview — redacted clocks never reveal what a choice would cost.
  const previewCount =
    !redacted && preview !== undefined && Number.isFinite(preview)
      ? Math.max(0, Math.floor(preview))
      : 0;
  const clockPreview: ClockPreview = {
    count: previewCount,
    overflow: previewCount > 0 && filled + previewCount > total,
    end: Math.min(total, Math.max(0, filled) + previewCount),
    animate: !shouldReduceMotion && !paused,
  };
  const hasPreview = previewCount > 0;
  const previewRootProps: Record<string, string> = hasPreview
    ? {
        "data-preview-count": String(previewCount),
        "data-preview-overflow": String(clockPreview.overflow),
      }
    : {};
  const isPreviewSegment = (i: number) => hasPreview && i >= Math.max(0, filled) && i < clockPreview.end;

  // Accessible name conveying fill state in every variant. Redacted clocks
  // stay ominous but announced; paused state is included.
  const ariaLabel = redacted
    ? `Hidden clock: progress unknown${paused ? ", paused" : ""}`
    : `${label}: ${filled} of ${total} segments filled${paused ? ", paused" : ""}${
        hasPreview
          ? `, ${previewCount} more if chosen${clockPreview.overflow ? ", overflows" : ""}`
          : ""
      }`;

  // With an onClick the clock is a real control (role="button", focusable,
  // Enter/Space operable). Without one it's a labelled graphic.
  // A consumer `onKeyDown` is COMPOSED with (not replaced by) the
  // activation handler — `{...props}` spreads after these, so the handler
  // must run both or Enter/Space activation silently dies.
  const a11yProps: React.HTMLAttributes<HTMLDivElement> = onClick
    ? {
        role: "button",
        tabIndex: 0,
        "aria-label": ariaLabel,
        onClick,
        onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
          onKeyDown?.(e);
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick();
          }
        },
      }
    : { role: "img", "aria-label": ariaLabel, onKeyDown };

  if (variant === "pie") {
    return (
      <div
        title={title}
        className={cn(
          "flex flex-col items-center gap-2 rounded-none p-2",
          "border-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] bg-[var(--surface)]",
          onClick && "cursor-pointer",
          paused && "opacity-60",
          className
        )}
        {...a11yProps}
        {...previewRootProps}
        {...props}
      >
        <PieClock
          filled={filled}
          total={total}
          mode={mode}
          redacted={redacted}
          preview={clockPreview}
        />
        {showLabel && (
          <span
            className={cn(
              "font-pixel text-[length:var(--typo-heading,12px)] font-medium",
              labelColor,
              redacted && "animate-pixel-pulse"
            )}
          >
            {displayLabel}
          </span>
        )}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div
        title={title}
        className={cn(
          "inline-flex items-center gap-2 rounded-none px-2 py-1",
          "border-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] bg-[var(--surface)]",
          onClick && "cursor-pointer",
          paused && "opacity-60",
          shouldPulse && "animate-pixel-pulse",
          className
        )}
        {...a11yProps}
        {...previewRootProps}
        {...props}
      >
        {showLabel && (
          <span
            className={cn(
              "font-pixel text-[length:var(--typo-body,10px)]",
              labelColor,
              redacted && "animate-pixel-pulse"
            )}
          >
            {displayLabel}
          </span>
        )}
        <div className="flex gap-0.5">
          {Array.from({ length: total }, (_, i) => (
            <div
              key={i}
              {...(isPreviewSegment(i) ? { "data-preview": "true" } : {})}
              className={cn(
                "h-2 w-2 rounded-none",
                isPreviewSegment(i)
                  ? cn("border", previewSegmentClass(clockPreview.overflow, clockPreview.animate))
                  : !redacted && i < filled
                    ? segmentFillClass(mode)
                    : "bg-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]"
              )}
            />
          ))}
        </div>
      </div>
    );
  }

  // Default variant — detailed panel
  return (
    <div
      title={title}
      className={cn(
        "rounded-none p-3",
        "border-2 border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] bg-[var(--surface)]",
        onClick && "cursor-pointer",
        paused && "opacity-60",
        shouldPulse && "ring-2 ring-[var(--error)] animate-pixel-pulse",
        className
      )}
      {...a11yProps}
      {...previewRootProps}
      {...props}
    >
      {/* Header */}
      <div className="mb-2 flex items-center justify-between gap-2">
        {showLabel && (
          <span
            className={cn(
              "font-pixel text-[length:var(--typo-heading,12px)] font-medium",
              labelColor,
              redacted && "animate-pixel-pulse"
            )}
          >
            {displayLabel}
          </span>
        )}
        <span className="font-terminal text-[length:var(--typo-label,11px)] text-[var(--foreground-muted)]">
          {redacted ? "?/?" : `${filled}/${total}`}
        </span>
      </div>

      {/* Segments */}
      <div className="flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <div
            key={i}
            {...(isPreviewSegment(i) ? { "data-preview": "true" } : {})}
            className={cn(
              "h-4 w-4 rounded-none border-2",
              isPreviewSegment(i)
                ? previewSegmentClass(clockPreview.overflow, clockPreview.animate)
                : !redacted && i < filled
                  ? mode === "countdown"
                    ? "border-[var(--warning)] bg-[var(--warning)]"
                    : "border-[var(--info)] bg-[var(--info)]"
                  : "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)] bg-[var(--surface)]"
            )}
          />
        ))}
      </div>

      {/* Complete status */}
      {isComplete && (
        <div className="mt-2 text-center">
          <span
            className={cn(
              "rounded-none border px-2 py-0.5 font-pixel text-[length:var(--typo-body,10px)] font-medium",
              mode === "countdown"
                ? "border-[color-mix(in_srgb,var(--error)_30%,transparent)] bg-[color-mix(in_srgb,var(--error)_20%,transparent)] text-[var(--error)]"
                : "border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_20%,transparent)] text-[var(--success)]"
            )}
          >
            {mode === "countdown" ? "TIME'S UP!" : "COMPLETE"}
          </span>
        </div>
      )}
    </div>
  );
}
