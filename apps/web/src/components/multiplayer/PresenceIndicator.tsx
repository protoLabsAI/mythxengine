"use client";

import { cn } from "@/lib/utils";

export type PresenceStatus = "online" | "idle" | "offline";

export interface PresenceIndicatorProps {
  /** Current presence status of the player */
  status: PresenceStatus;
  /** Optional player name shown as a tooltip / aria-label */
  playerName?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * PresenceIndicator — small status dot showing a player's online/idle/offline state.
 *
 * Online  → solid green dot
 * Idle    → pulsing amber/yellow dot
 * Offline → muted gray dot
 */
export function PresenceIndicator({
  status,
  playerName,
  className,
}: PresenceIndicatorProps) {
  const label = playerName
    ? `${playerName}: ${status}`
    : status;

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-block w-2 h-2 rounded-full shrink-0",
        status === "online" && "bg-[var(--success)]",
        status === "idle" && "bg-[var(--warning,#f59e0b)] animate-pulse",
        status === "offline" && "bg-[var(--foreground-muted)]/40",
        className
      )}
    />
  );
}

/**
 * PresenceIndicatorWithLabel — presence dot paired with an optional player name label.
 */
export function PresenceIndicatorWithLabel({
  status,
  playerName,
  className,
}: PresenceIndicatorProps) {
  const statusLabel: Record<PresenceStatus, string> = {
    online: "Online",
    idle: "Idle",
    offline: "Offline",
  };

  return (
    <span
      className={cn("inline-flex items-center gap-1.5", className)}
    >
      <PresenceIndicator status={status} playerName={playerName} />
      {playerName && (
        <span className="font-pixel text-xs text-[var(--foreground)] truncate">
          {playerName}
        </span>
      )}
      <span className="font-pixel text-[9px] text-[var(--foreground-muted)]">
        ({statusLabel[status]})
      </span>
    </span>
  );
}
