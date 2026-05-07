"use client";

import { PixelSegmentBar, PixelMotion } from "@mythxengine/mythx-theme/motion";
import type { Clock } from "@/contexts/GameStateContext";
import { cn } from "@/lib/utils";

/**
 * Props for ClockDisplay component
 */
export interface ClockDisplayProps {
  /** Clock data */
  clock: Clock;
  /** Visual variant */
  variant?: "default" | "compact" | "pie";
  /** Whether to show the label */
  showLabel?: boolean;
  /** Click handler */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Segment renderer for the progress bar
 * Fill color is semantic (amber for clock progress)
 */
function ClockSegment({ filled, index }: { filled: boolean; index: number }) {
  return (
    <PixelMotion
      key={index}
      steps={4}
      duration="fast"
      initial={{ scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ delay: index * 0.05 }}
      className={cn(
        "w-4 h-4 rounded-none border-2",
        filled
          ? "bg-[var(--warning)] border-[var(--warning)]"
          : "bg-[var(--surface)] border-[var(--foreground-muted)]/30"
      )}
    />
  );
}

/**
 * Pie chart clock display
 */
function PieClock({
  filled,
  total,
  type,
}: {
  filled: number;
  total: number;
  type: "countdown" | "progress";
}) {
  const percentage = total > 0 ? (filled / total) * 100 : 0;
  const color = type === "countdown" ? "var(--error)" : "var(--success)";
  const bgColor =
    type === "countdown"
      ? "color-mix(in srgb, var(--error) 30%, black)"
      : "color-mix(in srgb, var(--success) 30%, black)";

  // Calculate SVG arc
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  return (
    <svg width="80" height="80" viewBox="0 0 80 80" className="transform -rotate-90">
      {/* Background circle */}
      <circle cx="40" cy="40" r={radius} fill="none" stroke={bgColor} strokeWidth="8" />
      {/* Progress arc */}
      <PixelMotion
        as="span" // SVG elements don't work directly with PixelMotion
      >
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
          style={{
            transition: "stroke-dashoffset 0.1s steps(4, end)",
          }}
        />
      </PixelMotion>
      {/* Center text */}
      <text
        x="40"
        y="40"
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--foreground)"
        fontSize="16"
        fontWeight="bold"
        className="transform rotate-90"
        style={{ transformOrigin: "40px 40px" }}
      >
        {filled}/{total}
      </text>
    </svg>
  );
}

/**
 * ClockDisplay - Segment-based clock for tracking progress/countdowns
 *
 * Uses PixelSegmentBar for the visual representation.
 * Supports countdown (danger) and progress (success) modes.
 *
 * @example
 * ```tsx
 * <ClockDisplay
 *   clock={{ id: "1", name: "Ritual", segments: 6, filled: 4, type: "countdown" }}
 * />
 * ```
 */
export function ClockDisplay({
  clock,
  variant = "default",
  showLabel = true,
  onClick,
  className,
}: ClockDisplayProps) {
  const { name, segments, filled, type } = clock;
  const isComplete = filled >= segments;

  // Color based on type and state
  const getColor = () => {
    if (type === "countdown") {
      if (filled <= 1) return "text-[var(--error)]";
      if (filled <= segments / 3) return "text-[var(--warning)]";
      return "text-[var(--warning)]";
    }
    // Progress type
    if (isComplete) return "text-[var(--success)]";
    return "text-[var(--info)]";
  };

  if (variant === "pie") {
    return (
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={onClick ? { scale: 1.05 } : undefined}
        onClick={onClick}
        className={cn(
          "flex flex-col items-center gap-2 p-2 rounded-none",
          "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
          onClick && "cursor-pointer",
          className
        )}
      >
        <PieClock filled={filled} total={segments} type={type} />
        {showLabel && (
          <span
            className={cn("text-[length:var(--typo-heading)] font-pixel font-medium", getColor())}
          >
            {name}
          </span>
        )}
      </PixelMotion>
    );
  }

  if (variant === "compact") {
    return (
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={onClick ? { scale: 1.02 } : undefined}
        onClick={onClick}
        className={cn(
          "inline-flex items-center gap-2 px-2 py-1 rounded-none",
          "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
          onClick && "cursor-pointer",
          isComplete && type === "countdown" && "animate-pixel-pulse",
          className
        )}
      >
        {showLabel && (
          <span className={cn("text-[length:var(--typo-body)] font-pixel", getColor())}>
            {name}
          </span>
        )}
        <div className="flex gap-0.5">
          {Array.from({ length: segments }, (_, i) => (
            <div
              key={i}
              className={cn(
                "w-2 h-2 rounded-none",
                // Segment colors are semantic (countdown vs progress)
                i < filled
                  ? type === "countdown"
                    ? "bg-[var(--warning)]"
                    : "bg-[var(--info)]"
                  : "bg-[var(--foreground-muted)]/30"
              )}
            />
          ))}
        </div>
      </PixelMotion>
    );
  }

  // Default variant
  return (
    <PixelMotion
      steps={4}
      duration="fast"
      whileHover={onClick ? { scale: 1.02 } : undefined}
      onClick={onClick}
      className={cn(
        "p-3 rounded-none bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
        onClick && "cursor-pointer",
        isComplete && type === "countdown" && "ring-2 ring-[var(--error)] animate-pixel-pulse",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <span
          className={cn("text-[length:var(--typo-heading)] font-pixel font-medium", getColor())}
        >
          {name}
        </span>
        <span className="text-[length:var(--typo-label)] font-mono text-[var(--foreground-muted)]">
          {filled}/{segments}
        </span>
      </div>

      {/* Segments - colors are semantic (countdown vs progress) */}
      <PixelSegmentBar
        value={filled}
        max={segments}
        renderSegment={ClockSegment}
        gap={4}
        className={cn(type === "countdown" ? "text-[var(--warning)]" : "text-[var(--info)]")}
      />

      {/* Status label - semantic colors for complete state */}
      {isComplete && (
        <div className="mt-2 text-center">
          <span
            className={cn(
              "text-[length:var(--typo-body)] font-pixel font-medium px-2 py-0.5 rounded-none border",
              type === "countdown"
                ? "bg-[var(--error)]/20 text-[var(--error)] border-[var(--error)]/30"
                : "bg-[var(--success)]/20 text-[var(--success)] border-[var(--success)]/30"
            )}
          >
            {type === "countdown" ? "TIME'S UP!" : "COMPLETE"}
          </span>
        </div>
      )}
    </PixelMotion>
  );
}

/**
 * ClockList - Display multiple clocks
 */
export interface ClockListProps {
  /** Array of clocks */
  clocks: Clock[];
  /** Visual variant */
  variant?: ClockDisplayProps["variant"];
  /** Click handler */
  onClockClick?: (clock: Clock) => void;
  /** Additional CSS classes */
  className?: string;
}

export function ClockList({
  clocks,
  variant = "compact",
  onClockClick,
  className,
}: ClockListProps) {
  if (clocks.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {clocks.map((clock) => (
        <ClockDisplay
          key={clock.id}
          clock={clock}
          variant={variant}
          onClick={onClockClick ? () => onClockClick(clock) : undefined}
        />
      ))}
    </div>
  );
}
