"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { HPBar } from "@/components/game/HPBar";
import { OutcomeBadge } from "@/components/game/OutcomeBadge";
import { cn } from "@/lib/utils";
import type { OutcomeType } from "@mythxengine/types";

/**
 * Props for AttackResultCard component
 */
export interface AttackResultCardProps {
  /** Name of the attacker */
  attackerName: string;
  /** Name of the defender */
  defenderName: string;
  /** Whether the attack hit */
  hit: boolean;
  /** Damage dealt (0 if miss) */
  damage: number;
  /** The outcome type */
  outcome: OutcomeType;
  /** Defender's current HP after damage */
  defenderHp: number;
  /** Defender's maximum HP */
  defenderMaxHp: number;
  /** Conditions applied by the attack */
  conditionsApplied?: string[];
  /** Whether the defender was defeated */
  defeated?: boolean;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

/**
 * AttackResultCard - Rendered by GameEventFeed from WebSocket DAMAGE_DEALT events
 *
 * Displays the result of an attack including damage and HP changes.
 */
export function AttackResultCard({
  attackerName,
  defenderName,
  hit,
  damage,
  outcome,
  defenderHp,
  defenderMaxHp,
  conditionsApplied,
  defeated = false,
  status = "complete",
  className,
}: AttackResultCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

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
          <div className="w-4 h-4 border-2 border-[var(--destructive)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground-muted)]">
            {attackerName} attacks {defenderName}...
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
        "my-2 p-4 rounded-none border-2",
        "bg-[var(--surface)]",
        hit ? "border-[var(--destructive)]/50" : "border-[var(--foreground-muted)]/30",
        defeated && "ring-2 ring-[var(--destructive)] animate-pixel-pulse",
        className
      )}
    >
      {/* Header with outcome */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-[length:var(--typo-heading)] font-pixel text-[var(--foreground)]">
            <span className="text-[var(--accent)]">{attackerName}</span> attacks{" "}
            <span className="text-[var(--accent)]">{defenderName}</span>
          </span>
        </div>
        <OutcomeBadge outcome={outcome} variant="compact" />
      </div>

      {/* Attack result */}
      <div className="flex items-center gap-4 p-3 bg-[var(--background)]/50 rounded-none border-2 border-[var(--foreground-muted)]/20 mb-3">
        <div className="flex-1">
          <div className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] mb-1">
            Result
          </div>
          <div
            className={cn(
              "text-[length:var(--typo-title)] font-pixel font-bold",
              hit ? "text-[var(--destructive)]" : "text-[var(--foreground-muted)]"
            )}
          >
            {hit ? "HIT" : "MISS"}
          </div>
        </div>
        {hit && damage > 0 && (
          <div className="text-center">
            <div className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] mb-1">
              Damage
            </div>
            <PixelMotion
              initial={{ scale: 1.5 }}
              animate={{ scale: 1 }}
              className="text-[length:var(--typo-title)] font-pixel font-bold text-[var(--destructive)]"
            >
              {damage}
            </PixelMotion>
          </div>
        )}
      </div>

      {/* Defender HP */}
      <div className="mb-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]">
            {defenderName}&apos;s HP
          </span>
          <span className="text-[length:var(--typo-label)] font-mono text-[var(--foreground-secondary)]">
            {defenderHp}/{defenderMaxHp}
          </span>
        </div>
        <HPBar
          current={defenderHp}
          max={defenderMaxHp}
          variant="default"
          damaged={hit && damage > 0}
        />
      </div>

      {/* Conditions applied */}
      {conditionsApplied && conditionsApplied.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {conditionsApplied.map((condition) => (
            <span
              key={condition}
              className="text-[length:var(--typo-body)] font-pixel px-2 py-0.5 rounded-none bg-[var(--warning)]/20 text-[var(--warning)] border border-[var(--warning)]/30"
            >
              +{condition}
            </span>
          ))}
        </div>
      )}

      {/* Defeated indicator */}
      {defeated && (
        <div className="text-center mt-2">
          <span className="text-[length:var(--typo-heading)] font-pixel font-bold px-3 py-1 rounded-none bg-[var(--destructive)]/20 text-[var(--destructive)] border border-[var(--destructive)]/30">
            DEFEATED!
          </span>
        </div>
      )}
    </PixelMotion>
  );
}
