"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Props for TimePassCard component
 */
export interface TimePassCardProps {
  /** Game-time before the advance (formatted) */
  previousFormatted: string;
  /** Game-time after the advance (formatted) */
  currentFormatted: string;
  /** How many minutes were advanced */
  minutesAdvanced: number;
  /** Optional list of expired deadlines triggered by the advance */
  expiredDeadlines?: Array<{ name: string }>;
  /** Optional list of deadlines about to fire */
  approachingDeadlines?: Array<{ name: string; minutesRemaining?: number }>;
  /** Optional list of conditions that wore off due to time passing */
  expiredConditions?: Array<{ characterName: string; conditionName: string }>;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  className?: string;
}

/**
 * TimePassCard - Auto-rendered from advance_time server tool output.
 *
 * Time advance previously only updated the HudBar — easy for the
 * player to miss in mid-conversation. This card surfaces the jump
 * as an inline narrative beat and lists deadlines / conditions that
 * triggered as a result.
 */
export function TimePassCard({
  previousFormatted,
  currentFormatted,
  minutesAdvanced,
  expiredDeadlines,
  approachingDeadlines,
  expiredConditions,
  status = "complete",
  className,
}: TimePassCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-(--surface) border-2 border-(--foreground-muted)/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-(--accent) border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-(--foreground-muted)">
            Advancing time...
          </span>
        </div>
      </PixelMotion>
    );
  }

  // Pretty duration: minutes for short, hours for medium, days for long.
  const duration = formatDuration(minutesAdvanced);

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 p-4 rounded-none border-2 bg-(--surface) border-(--foreground-muted)/40",
        className
      )}
    >
      <div className="flex items-center gap-2 mb-2">
        <Icon name="ui-clock" size="xs" className="text-(--foreground-muted)" />
        <span className="text-[length:var(--typo-heading)] font-pixel uppercase tracking-wider text-(--foreground-muted)">
          {duration} pass
        </span>
      </div>

      <div className="flex items-center gap-3 text-[length:var(--typo-body)] font-pixel">
        <span className="text-(--foreground-muted)/70">{previousFormatted}</span>
        <Icon name="ui-arrow-right" size="xs" className="text-(--foreground-muted)" />
        <span className="text-(--foreground)">{currentFormatted}</span>
      </div>

      {(expiredDeadlines?.length ?? 0) > 0 && (
        <div className="mt-3 pt-3 border-t border-(--destructive)/30">
          <div className="text-[length:var(--typo-secondary)] font-pixel uppercase tracking-wider text-(--destructive) mb-1">
            Deadlines passed
          </div>
          <ul className="text-[length:var(--typo-body)] text-(--foreground)">
            {expiredDeadlines!.map((d, i) => (
              <li key={i}>• {d.name}</li>
            ))}
          </ul>
        </div>
      )}

      {(approachingDeadlines?.length ?? 0) > 0 && (
        <div className="mt-3 pt-3 border-t border-(--warning)/30">
          <div className="text-[length:var(--typo-secondary)] font-pixel uppercase tracking-wider text-(--warning) mb-1">
            Approaching
          </div>
          <ul className="text-[length:var(--typo-body)] text-(--foreground)">
            {approachingDeadlines!.map((d, i) => (
              <li key={i}>
                • {d.name}
                {d.minutesRemaining !== undefined && (
                  <span className="text-(--foreground-muted)">
                    {" "}
                    — {formatDuration(d.minutesRemaining)} left
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(expiredConditions?.length ?? 0) > 0 && (
        <div className="mt-3 pt-3 border-t border-(--success)/30">
          <div className="text-[length:var(--typo-secondary)] font-pixel uppercase tracking-wider text-(--success) mb-1">
            Conditions cleared
          </div>
          <ul className="text-[length:var(--typo-body)] text-(--foreground)">
            {expiredConditions!.map((c, i) => (
              <li key={i}>
                • {c.characterName}: {c.conditionName}
              </li>
            ))}
          </ul>
        </div>
      )}
    </PixelMotion>
  );
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = minutes / 60;
  if (hours < 24) {
    const rounded = Math.round(hours * 10) / 10;
    return `${rounded} hour${rounded === 1 ? "" : "s"}`;
  }
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days} day${days === 1 ? "" : "s"}`;
}
