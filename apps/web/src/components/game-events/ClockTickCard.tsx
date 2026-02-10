"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { ClockDisplay } from "@/components/game/ClockDisplay";
import type { Clock } from "@/contexts/GameStateContext";
import { cn } from "@/lib/utils";

/**
 * Props for ClockTickCard component
 */
export interface ClockTickCardProps {
  /** Clock name */
  clockName: string;
  /** Previous segment count */
  previousFilled: number;
  /** New segment count */
  newFilled: number;
  /** Total segments */
  totalSegments: number;
  /** Clock type */
  type: "countdown" | "progress";
  /** Reason for the tick */
  reason?: string;
  /** Whether the clock completed */
  completed?: boolean;
  /** Effect triggered on completion */
  triggerEffect?: string;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

/**
 * ClockTickCard - Rendered by GameEventFeed from WebSocket CLOCK_TICKED events
 *
 * Displays clock advancement with before/after visualization.
 */
export function ClockTickCard({
  clockName,
  previousFilled,
  newFilled,
  totalSegments,
  type,
  reason,
  completed = false,
  triggerEffect,
  status = "complete",
  className,
}: ClockTickCardProps) {
  const isLoading = status === "executing" || status === "inProgress";
  const ticks = newFilled - previousFilled;

  // Create a Clock object for the ClockDisplay component
  const clock: Clock = {
    id: "display",
    name: clockName,
    segments: totalSegments,
    filled: newFilled,
    type,
  };

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-2">
          <div
            className="w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-none animate-pixel-spin"
            aria-hidden="true"
          />
          <span className="text-sm font-pixel text-[var(--foreground-muted)]">
            Clock ticking...
          </span>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 p-4 rounded-none border-2 bg-[var(--surface)]",
        completed && type === "countdown" && "border-red-500/50 ring-2 ring-red-500/30",
        completed && type === "progress" && "border-green-500/50 ring-2 ring-green-500/30",
        !completed && "border-amber-500/50",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-pixel text-[var(--accent)]">{clockName}</span>
        <PixelMotion
          initial={{ scale: 1.5 }}
          animate={{ scale: 1 }}
          className={cn(
            "text-sm font-pixel font-bold px-2 py-0.5 rounded-none border",
            type === "countdown" && "bg-amber-500/20 text-amber-400 border-amber-500/30",
            type === "progress" && "bg-blue-500/20 text-blue-400 border-blue-500/30"
          )}
        >
          +{ticks} {ticks === 1 ? "tick" : "ticks"}
        </PixelMotion>
      </div>

      {/* Reason if provided */}
      {reason && (
        <div className="text-sm text-[var(--foreground-secondary)] mb-3 italic">
          {reason}
        </div>
      )}

      {/* Before/After display */}
      <div className="flex items-center gap-4 p-3 bg-[var(--background)]/50 rounded-none border-2 border-[var(--foreground-muted)]/20 mb-3">
        <div className="flex-1 text-center">
          <div className="text-xs font-pixel text-[var(--foreground-muted)] mb-1">Before</div>
          <div className="text-lg font-mono text-[var(--foreground-secondary)]">
            {previousFilled}/{totalSegments}
          </div>
        </div>
        <span className="text-[var(--foreground-muted)]">&rarr;</span>
        <div className="flex-1 text-center">
          <div className="text-xs font-pixel text-[var(--foreground-muted)] mb-1">After</div>
          <div className={cn(
            "text-lg font-mono font-bold",
            completed && type === "countdown" && "text-red-400",
            completed && type === "progress" && "text-green-400",
            !completed && "text-amber-400"
          )}>
            {newFilled}/{totalSegments}
          </div>
        </div>
      </div>

      {/* Clock visualization */}
      <ClockDisplay
        clock={clock}
        variant="compact"
        showLabel={false}
      />

      {/* Completion effect */}
      {completed && (
        <PixelMotion
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className={cn(
            "mt-4 p-3 rounded-none border-2",
            type === "countdown"
              ? "bg-red-500/10 border-red-500/30"
              : "bg-green-500/10 border-green-500/30"
          )}
        >
          <div className={cn(
            "flex items-center gap-2",
            type === "countdown" ? "text-red-400" : "text-green-400"
          )}>
            <span className="text-lg">{type === "countdown" ? "!" : "+"}</span>
            <div>
              <div className="text-sm font-pixel font-bold">
                {type === "countdown" ? "TIME'S UP!" : "CLOCK COMPLETE"}
              </div>
              {triggerEffect && (
                <div className={cn(
                  "text-xs font-pixel mt-1",
                  type === "countdown" ? "text-red-300" : "text-green-300"
                )}>
                  {triggerEffect}
                </div>
              )}
            </div>
          </div>
        </PixelMotion>
      )}
    </PixelMotion>
  );
}
