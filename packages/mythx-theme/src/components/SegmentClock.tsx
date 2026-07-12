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
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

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

/** SVG pie/ring form of the clock. */
function PieClock({
  filled,
  total,
  mode,
  redacted,
}: {
  filled: number;
  total: number;
  mode: SegmentClockMode;
  redacted: boolean;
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

  // Accessible name conveying fill state in every variant. Redacted clocks
  // stay ominous but announced; paused state is included.
  const ariaLabel = redacted
    ? `Hidden clock: progress unknown${paused ? ", paused" : ""}`
    : `${label}: ${filled} of ${total} segments filled${paused ? ", paused" : ""}`;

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
        {...props}
      >
        <PieClock filled={filled} total={total} mode={mode} redacted={redacted} />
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
              className={cn(
                "h-2 w-2 rounded-none",
                !redacted && i < filled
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
            className={cn(
              "h-4 w-4 rounded-none border-2",
              !redacted && i < filled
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
