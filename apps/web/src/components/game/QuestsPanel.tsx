"use client";

import { cn } from "@/lib/utils";
import { typo, pixelSurface } from "@/lib/styles";
import type { DeadlineSnapshot } from "@mythxengine/types";
import type { Clock } from "@/contexts/GameStateContext";
import { ClockDisplay } from "./ClockDisplay";

/**
 * Format a duration in minutes as human-readable text. Mirrors the
 * helper in DeadlineTracker so the panel can stand alone — duplicating
 * a 6-line pure function is cheaper than an indirection layer.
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

export interface QuestsPanelProps {
  clocks: Clock[];
  deadlines: DeadlineSnapshot[];
  className?: string;
}

/**
 * QuestsPanel — drawer body for the QUESTS tab.
 *
 * Surfaces the two engine concepts that exert pressure on the player
 * but had no persistent home in the UI: active situation clocks
 * (countdowns toward doom — "fire spreads", "guard rotation") and
 * deadlines (timed events — "gates close at sundown"). The HUD shows
 * deadlines compactly, but anything more than ~2 deadlines or any
 * active clock can't fit there. This panel is the full board.
 *
 * Layout:
 * - Active Clocks section: each clock gets its full ClockDisplay (with
 *   doom subtitle if the engine attached one).
 * - Deadlines section: countdown chips, sorted closest-first; warn
 *   style under 60 minutes.
 * - Empty state: short hint that quests live here when active.
 */
export function QuestsPanel({ clocks, deadlines, className }: QuestsPanelProps) {
  const hasClocks = clocks.length > 0;
  const hasDeadlines = deadlines.length > 0;

  if (!hasClocks && !hasDeadlines) {
    return (
      <div
        className={cn(
          pixelSurface,
          "p-4 text-center",
          typo.body,
          "text-[var(--foreground-muted)]",
          className
        )}
      >
        No active quests. Deadlines and situation clocks will show up here once the GM sets one
        ticking.
      </div>
    );
  }

  const sortedDeadlines = [...deadlines].sort((a, b) => a.minutesRemaining - b.minutesRemaining);

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {hasClocks && (
        <section className={cn(pixelSurface, "p-3")}>
          <h3 className={cn(typo.heading, "mb-2 text-[var(--foreground)]")}>Active Clocks</h3>
          <ul className="flex flex-col gap-3">
            {clocks.map((clock) => (
              <li key={clock.id} className="flex flex-col gap-1">
                <ClockDisplay clock={clock} variant="default" showLabel />
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasDeadlines && (
        <section className={cn(pixelSurface, "p-3")}>
          <h3 className={cn(typo.heading, "mb-2 text-[var(--foreground)]")}>Deadlines</h3>
          <ul className="flex flex-col gap-2">
            {sortedDeadlines.map((d) => {
              const isWarn = d.minutesRemaining <= 60;
              const isExpired = d.minutesRemaining <= 0;
              return (
                <li
                  key={d.id}
                  className="flex items-baseline justify-between gap-2"
                  title={d.description || d.name}
                >
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span aria-hidden>⏳</span>
                    <span className={cn(typo.bodyPixel, "truncate text-[var(--foreground)]")}>
                      {d.name}
                    </span>
                  </div>
                  <span
                    className={cn(typo.label, "whitespace-nowrap")}
                    style={{
                      color: isExpired || isWarn ? "var(--error)" : "var(--foreground-muted)",
                    }}
                  >
                    {formatDuration(d.minutesRemaining)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
