"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { StressBar } from "@/components/game/StressBar";
import { cn } from "@/lib/utils";

/**
 * Props for StressChangeCard component
 */
export interface StressChangeCardProps {
  /** Name of the character */
  characterName: string;
  /** Previous stress level */
  previousStress: number;
  /** New stress level */
  newStress: number;
  /** Maximum stress */
  maxStress: number;
  /** Reason for stress change */
  reason: string;
  /** Whether trauma was triggered */
  traumaTriggered?: boolean;
  /** Trauma type if triggered */
  traumaType?: string;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

/**
 * StressChangeCard - Rendered by GameEventFeed from WebSocket STRESS_CHANGED events
 *
 * Displays stress changes with bar animation and trauma warnings.
 */
export function StressChangeCard({
  characterName,
  previousStress,
  newStress,
  maxStress,
  reason,
  traumaTriggered = false,
  traumaType,
  status = "complete",
  className,
}: StressChangeCardProps) {
  const isLoading = status === "executing" || status === "inProgress";
  const stressChange = newStress - previousStress;
  const isGaining = stressChange > 0;
  const isRecovering = stressChange < 0;

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-[var(--warning)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-muted)]">
            {characterName} stress changing...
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
        traumaTriggered &&
          "border-[var(--error)]/50 ring-2 ring-[var(--error)]/30 animate-pixel-pulse",
        isGaining && !traumaTriggered && "border-[var(--warning)]/50",
        isRecovering && "border-[var(--info)]/50",
        !isGaining && !isRecovering && !traumaTriggered && "border-[var(--foreground-muted)]/30",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--accent)]">
          {characterName}
        </span>
        <PixelMotion
          initial={{ scale: 1.5 }}
          animate={{ scale: 1 }}
          className={cn(
            "text-[length:var(--typo-heading)] font-pixel font-bold px-2 py-0.5 rounded-none border",
            isGaining && "bg-[var(--warning)]/20 text-[var(--warning)] border-[var(--warning)]/30",
            isRecovering && "bg-[var(--info)]/20 text-[var(--info)] border-[var(--info)]/30"
          )}
        >
          {stressChange > 0 ? "+" : ""}
          {stressChange} Stress
        </PixelMotion>
      </div>

      {/* Reason */}
      <div className="text-[length:var(--typo-body)] text-[var(--foreground-secondary)] mb-3 italic">
        {reason}
      </div>

      {/* Stress bar with before/after */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
          <span className="font-pixel w-12">Before:</span>
          <span className="font-mono">
            {previousStress}/{maxStress}
          </span>
        </div>
        <StressBar
          current={newStress}
          max={maxStress}
          variant="default"
          stressed={isGaining}
          traumaTriggered={traumaTriggered}
        />
        <div className="flex items-center gap-2 text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
          <span className="font-pixel w-12">After:</span>
          <span
            className={cn(
              "font-mono font-bold",
              traumaTriggered && "text-[var(--error)]",
              !traumaTriggered && isGaining && "text-[var(--warning)]",
              isRecovering && "text-[var(--info)]"
            )}
          >
            {newStress}/{maxStress}
          </span>
        </div>
      </div>

      {/* Trauma triggered warning */}
      {traumaTriggered && (
        <PixelMotion
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className="mt-4 p-3 bg-[var(--error)]/10 rounded-none border-2 border-[var(--error)]/30"
        >
          <div className="flex items-center gap-2 text-[var(--error)]">
            <span className="text-[length:var(--typo-title)] font-pixel">!</span>
            <div>
              <div className="text-[length:var(--typo-heading)] font-pixel font-bold">
                TRAUMA TRIGGERED
              </div>
              {traumaType && (
                <div className="text-[length:var(--typo-body)] font-pixel text-[var(--error)] mt-1">
                  {traumaType}
                </div>
              )}
            </div>
          </div>
        </PixelMotion>
      )}
    </PixelMotion>
  );
}
