"use client";

import { useEffect, useState } from "react";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { TurnSnapshot } from "@/server/game-loop/turns";

// ============================================================================
// Props
// ============================================================================

export interface TurnIndicatorProps {
  /** Turn snapshot from the game loop */
  turnSnapshot: TurnSnapshot | null;
  /**
   * The player ID for the local client.
   * When set and matches the current player, shows the "YOUR TURN" banner.
   */
  localPlayerId?: string;
  /**
   * Whether to show a turn timer (optional, configurable).
   * When provided, counts down from this value in seconds.
   */
  timerSeconds?: number;
  /** Additional CSS classes */
  className?: string;
}

// ============================================================================
// Timer sub-component
// ============================================================================

interface TurnTimerProps {
  /** Total seconds for the timer */
  totalSeconds: number;
  /** Whether to reset (fires when currentPlayerId changes) */
  resetKey: string | null;
}

function TurnTimer({ totalSeconds, resetKey }: TurnTimerProps) {
  const [remaining, setRemaining] = useState(totalSeconds);

  // Reset timer whenever the active player changes
  useEffect(() => {
    setRemaining(totalSeconds);
  }, [resetKey, totalSeconds]);

  // Countdown tick
  useEffect(() => {
    if (remaining <= 0) return;
    const id = setTimeout(() => setRemaining((s: number) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [remaining]);

  const pct = remaining / totalSeconds;
  const isUrgent = remaining <= Math.min(10, totalSeconds * 0.25);

  return (
    <div className="flex items-center gap-1.5 mt-1.5">
      {/* Bar */}
      <div
        className={cn(
          "flex-1 h-1.5 rounded-none overflow-hidden",
          "bg-[var(--foreground-muted)]/20"
        )}
      >
        <div
          className={cn(
            "h-full transition-all duration-1000 ease-linear",
            isUrgent ? "bg-[var(--error)]" : "bg-[var(--warning)]"
          )}
          style={{ width: `${pct * 100}%` }}
        />
      </div>
      {/* Numeric countdown */}
      <span
        className={cn(
          "font-mono text-[10px] tabular-nums w-6 text-right",
          isUrgent
            ? "text-[var(--error)]"
            : "text-[var(--foreground-muted)]"
        )}
      >
        {remaining}s
      </span>
    </div>
  );
}

// ============================================================================
// TurnIndicator
// ============================================================================

/**
 * TurnIndicator — Prominent display for whose turn it is.
 *
 * Shows:
 * - "YOUR TURN" banner (animated) when it's the local player's turn
 * - Current player name with round badge
 * - Optional turn countdown timer
 * - Waiting-for-input indicator when the server has requested player input
 *
 * When `turnSnapshot` is null or turns are not active, renders nothing.
 *
 * @example
 * ```tsx
 * <TurnIndicator
 *   turnSnapshot={turnSnapshot}
 *   localPlayerId={myPlayerId}
 *   timerSeconds={60}
 * />
 * ```
 */
export function TurnIndicator({
  turnSnapshot,
  localPlayerId,
  timerSeconds,
  className,
}: TurnIndicatorProps) {
  if (!turnSnapshot || !turnSnapshot.active) return null;

  const isMyTurn =
    localPlayerId != null &&
    turnSnapshot.currentPlayerId === localPlayerId;

  const showTimer =
    timerSeconds != null &&
    timerSeconds > 0 &&
    turnSnapshot.waitingForHumanInput;

  return (
    <PixelMotion
      steps={4}
      duration="normal"
      animate={isMyTurn ? { scale: [1, 1.02, 1] } : { scale: 1 }}
      className={cn(
        "flex flex-col px-3 py-2 rounded-none",
        "border-2",
        isMyTurn
          ? "bg-[var(--warning)]/10 border-[var(--warning)]/60"
          : "bg-[var(--surface)] border-[var(--foreground-muted)]/30",
        className
      )}
    >
      {/* Header row */}
      <div className="flex items-center gap-2">
        {/* Round badge */}
        <Badge variant="error" size="sm">
          Round {turnSnapshot.round}
        </Badge>

        {/* Current player label */}
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          {isMyTurn ? (
            <>
              {/* Pulsing arrow for current player */}
              <PixelMotion
                steps={2}
                duration="fast"
                animate={{ x: [0, 3, 0] }}
                className="text-[var(--warning)] text-xs flex-shrink-0"
              >
                &#9654;
              </PixelMotion>
              <span className="font-pixel text-xs text-[var(--warning)] font-bold uppercase tracking-wide truncate">
                YOUR TURN
              </span>
            </>
          ) : (
            <>
              <span className="text-[var(--foreground-muted)] text-[10px] font-pixel flex-shrink-0">
                Turn:
              </span>
              <span
                className="font-pixel text-xs text-[var(--info)] truncate"
                title={turnSnapshot.currentPlayerName ?? "Unknown"}
              >
                {turnSnapshot.currentPlayerName ?? "—"}
              </span>
            </>
          )}
        </div>

        {/* Waiting indicator badge */}
        {turnSnapshot.waitingForHumanInput && (
          <PixelMotion
            steps={2}
            duration="normal"
            animate={{ opacity: [1, 0.4, 1] }}
            className="flex-shrink-0"
          >
            <Badge variant="warning" size="sm">
              Waiting…
            </Badge>
          </PixelMotion>
        )}
      </div>

      {/* Pending prompt */}
      {isMyTurn && turnSnapshot.pendingPrompt && (
        <p className="mt-1.5 text-[10px] font-pixel text-[var(--foreground-secondary)] leading-snug line-clamp-2">
          {turnSnapshot.pendingPrompt}
        </p>
      )}

      {/* Preset choices */}
      {isMyTurn &&
        turnSnapshot.pendingChoices &&
        turnSnapshot.pendingChoices.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {turnSnapshot.pendingChoices.map((choice, i) => (
              <span
                key={i}
                className={cn(
                  "text-[9px] font-pixel px-1.5 py-0.5 rounded-none",
                  "bg-[var(--warning)]/10 border border-[var(--warning)]/30",
                  "text-[var(--warning)]"
                )}
              >
                {choice}
              </span>
            ))}
          </div>
        )}

      {/* Optional timer */}
      {showTimer && (
        <TurnTimer
          totalSeconds={timerSeconds!}
          resetKey={turnSnapshot.currentPlayerId}
        />
      )}
    </PixelMotion>
  );
}

/**
 * TurnIndicatorCompact — Minimal inline turn indicator for headers/HUDs.
 *
 * Shows a single line: "Round N · PlayerName's turn" or "YOUR TURN"
 */
export function TurnIndicatorCompact({
  turnSnapshot,
  localPlayerId,
  className,
}: Pick<TurnIndicatorProps, "turnSnapshot" | "localPlayerId" | "className">) {
  if (!turnSnapshot || !turnSnapshot.active) return null;

  const isMyTurn =
    localPlayerId != null &&
    turnSnapshot.currentPlayerId === localPlayerId;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 px-2 py-1 rounded-none",
        "border text-xs font-pixel",
        isMyTurn
          ? "bg-[var(--warning)]/10 border-[var(--warning)]/50 text-[var(--warning)]"
          : "bg-[var(--surface)] border-[var(--foreground-muted)]/30 text-[var(--foreground-secondary)]",
        className
      )}
    >
      <span className="font-medium">Round {turnSnapshot.round}</span>
      <span className="text-[var(--foreground-muted)]">·</span>
      <span>
        {isMyTurn
          ? "YOUR TURN"
          : `${turnSnapshot.currentPlayerName ?? "Unknown"}'s turn`}
      </span>
    </div>
  );
}
