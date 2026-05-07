"use client";

import { useEffect, useState } from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import type { TimeSnapshot } from "@mythxengine/types";
import { cn } from "@/lib/utils";

/**
 * Props for TimeTracker component
 */
export interface TimeTrackerProps {
  /** Time state */
  time: TimeSnapshot;
  /** Visual variant */
  variant?: "default" | "compact" | "detailed";
  /** Whether to animate time changes */
  animate?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Get time of day period
 */
function getTimePeriod(hour: number): {
  label: string;
  icon: string;
  color: string;
} {
  if (hour >= 5 && hour < 7) {
    return { label: "Dawn", icon: "🌅", color: "text-[var(--warning)]" };
  }
  if (hour >= 7 && hour < 12) {
    return { label: "Morning", icon: "☀️", color: "text-[var(--warning)]" };
  }
  if (hour >= 12 && hour < 14) {
    return { label: "Midday", icon: "🌞", color: "text-[var(--warning)]" };
  }
  if (hour >= 14 && hour < 18) {
    return { label: "Afternoon", icon: "🌤️", color: "text-[var(--warning)]" };
  }
  if (hour >= 18 && hour < 20) {
    return { label: "Dusk", icon: "🌇", color: "text-[var(--warning)]" };
  }
  if (hour >= 20 && hour < 23) {
    return { label: "Evening", icon: "🌙", color: "text-[var(--primary)]" };
  }
  return { label: "Night", icon: "🌑", color: "text-[var(--foreground-muted)]" };
}

/**
 * Format time as HH:MM
 */
function formatTime(hour: number, minute: number): string {
  return `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
}

/**
 * TimeTracker - Game time display with day/night indication
 *
 * Shows current game time with period-of-day icon.
 * Animates on time changes.
 *
 * @example
 * ```tsx
 * <TimeTracker time={gameState.time} variant="default" />
 * ```
 */
export function TimeTracker({
  time,
  variant = "default",
  animate = true,
  className,
}: TimeTrackerProps) {
  const { day, hour, minute } = time;
  const period = getTimePeriod(hour);

  // Track previous time for animation
  const [prevTime, setPrevTime] = useState({ day, hour, minute });
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    if (day !== prevTime.day || hour !== prevTime.hour || minute !== prevTime.minute) {
      setIsAnimating(true);
      const timer = setTimeout(() => {
        setIsAnimating(false);
        setPrevTime({ day, hour, minute });
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [day, hour, minute, prevTime]);

  if (variant === "compact") {
    return (
      <PixelMotion
        steps={4}
        duration="fast"
        animate={animate && isAnimating ? { scale: [1, 1.05, 1] } : { scale: 1 }}
        className={cn(
          "inline-flex items-center gap-1.5 px-2 py-1 rounded-none",
          "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
          className
        )}
      >
        <span>{period.icon}</span>
        <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground)]">
          Day {day}, {formatTime(hour, minute)}
        </span>
      </PixelMotion>
    );
  }

  if (variant === "detailed") {
    return (
      <PixelMotion
        steps={4}
        duration="fast"
        animate={animate && isAnimating ? { y: [0, -2, 0] } : { y: 0 }}
        className={cn(
          "p-3 rounded-none bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
          className
        )}
      >
        {/* Day display */}
        <div className="flex items-center justify-between mb-2">
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-body)] font-pixel uppercase">
            Day
          </span>
          <span className="text-[length:var(--typo-title)] font-bold font-mono text-[var(--foreground)]">
            {day}
          </span>
        </div>

        {/* Time display */}
        <div className="flex items-center justify-center gap-2 mb-2">
          <span className="text-[length:var(--typo-title)]">{period.icon}</span>
          <span className="text-[length:var(--typo-title)] font-mono text-[var(--foreground)]">
            {formatTime(hour, minute)}
          </span>
        </div>

        {/* Period label - time-of-day colors are semantic */}
        <div className="text-center">
          <span
            className={cn("text-[length:var(--typo-heading)] font-pixel font-medium", period.color)}
          >
            {period.label}
          </span>
        </div>
      </PixelMotion>
    );
  }

  // Default variant
  return (
    <PixelMotion
      steps={4}
      duration="fast"
      animate={animate && isAnimating ? { scale: [1, 1.02, 1] } : { scale: 1 }}
      className={cn(
        "flex items-center gap-3 p-2 rounded-none",
        "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
        className
      )}
    >
      {/* Period icon */}
      <div className="text-[length:var(--typo-title)]">{period.icon}</div>

      {/* Time info */}
      <div className="flex flex-col">
        <div className="flex items-baseline gap-2">
          <span className="text-[length:var(--typo-title)] font-mono text-[var(--foreground)]">
            {formatTime(hour, minute)}
          </span>
          {/* Period colors are semantic (time of day) */}
          <span
            className={cn("text-[length:var(--typo-body)] font-pixel font-medium", period.color)}
          >
            {period.label}
          </span>
        </div>
        <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
          Day {day}
        </span>
      </div>
    </PixelMotion>
  );
}

/**
 * TimeTrackerInline - Minimal inline time display
 */
export function TimeTrackerInline({
  time,
  className,
}: Pick<TimeTrackerProps, "time" | "className">) {
  const period = getTimePeriod(time.hour);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-secondary)]",
        className
      )}
    >
      <span>{period.icon}</span>
      <span>
        Day {time.day}, {formatTime(time.hour, time.minute)}
      </span>
    </span>
  );
}
