"use client";

import { SegmentClock } from "@mythxengine/glyphkit";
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
 * ClockDisplay - Segment-based clock for tracking progress/countdowns
 *
 * Thin adapter mapping the app's `Clock` shape (GameStateContext) onto
 * GlyphKit's `SegmentClock`, which owns the segment/pie rendering,
 * countdown vs progress coloring, and the completion states.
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
  return (
    <SegmentClock
      label={clock.name}
      filled={clock.filled}
      total={clock.segments}
      mode={clock.type}
      variant={variant}
      showLabel={showLabel}
      onClick={onClick}
      className={className}
    />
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
