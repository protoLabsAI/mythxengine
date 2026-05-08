"use client";

import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import type { DeadlineSnapshot } from "@mythxengine/types";

export interface DeadlineTrackerProps {
  deadlines: DeadlineSnapshot[];
  className?: string;
}

/**
 * Format a duration in minutes as human-readable text.
 * `90` → `"1h 30m"`, `45` → `"45m"`, `1440` → `"1d 0h"`.
 */
function formatDuration(minutes: number): string {
  if (minutes <= 0) return "expired";
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

/**
 * DeadlineTracker — surfaces active deadlines in the HUD.
 *
 * Engine has deadlines (Ch 9.2 — countdown timers with flag-on-expire)
 * but they had no persistent UI. Players couldn't see "the gates close
 * at sundown" until they'd already missed it. This component shows
 * each active deadline with a name + countdown, with a red warn style
 * when within an hour.
 *
 * Empty state renders nothing — caller can drop this into any HUD slot
 * without conditional rendering.
 */
export function DeadlineTracker({ deadlines, className }: DeadlineTrackerProps) {
  if (!deadlines || deadlines.length === 0) return null;

  // Sort by urgency — closest expirations first.
  const sorted = [...deadlines].sort((a, b) => a.minutesRemaining - b.minutesRemaining);

  return (
    <div className={cn("flex items-center gap-2", className)}>
      {sorted.map((d) => {
        const isWarn = d.minutesRemaining <= 60;
        const isExpired = d.minutesRemaining <= 0;
        return (
          <div
            key={d.id}
            className={cn(
              typo.label,
              "flex items-center gap-1 px-1.5 py-0.5 whitespace-nowrap",
              "border"
            )}
            style={{
              color: isExpired || isWarn ? "var(--error)" : "var(--foreground-muted)",
              borderColor:
                isExpired || isWarn
                  ? "var(--error)"
                  : "color-mix(in srgb, var(--foreground-muted) 30%, transparent)",
              background:
                isExpired || isWarn ? "var(--error-bg, rgba(255,0,0,0.08))" : "transparent",
            }}
            title={d.description || d.name}
          >
            <span aria-hidden>⏳</span>
            <span>{d.name}</span>
            <span className="opacity-70">{formatDuration(d.minutesRemaining)}</span>
          </div>
        );
      })}
    </div>
  );
}
