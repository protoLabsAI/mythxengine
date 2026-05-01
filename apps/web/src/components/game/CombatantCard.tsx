"use client";

import { PixelCard, PixelMotion } from "@mythxengine/mythx-theme/motion";
import type { CombatantSnapshot } from "@mythxengine/types";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { HPBar } from "./HPBar";

/**
 * Props for CombatantCard component
 */
export interface CombatantCardProps {
  /** Combatant data from combat snapshot */
  combatant: CombatantSnapshot;
  /** Whether this is the active turn */
  isCurrentTurn?: boolean;
  /** Whether this card is selected (as a target) */
  isSelected?: boolean;
  /** Whether this combatant can be targeted */
  isTargetable?: boolean;
  /** Damage feedback: amount to flash (clears after animation) */
  damageFlash?: number;
  /** Click handler */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Portrait placeholder for a combatant
 */
function PortraitPlaceholder({
  name: _name,
  isEnemy,
  isDead,
}: {
  name: string;
  isEnemy: boolean;
  isDead: boolean;
}) {
  return (
    <div
      className={cn(
        "w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-none",
        "border border-[var(--foreground-muted)]/30",
        isEnemy ? "bg-[var(--error)]/10" : "bg-[var(--info)]/10",
        isDead && "opacity-40 grayscale"
      )}
    >
      <span
        className={cn(
          "text-[length:var(--typo-title)] font-pixel select-none",
          isEnemy ? "text-[var(--error)]" : "text-[var(--info)]"
        )}
        aria-hidden
      >
        {isEnemy ? "👿" : "🧑"}
      </span>
    </div>
  );
}

/**
 * CombatantCard — Card showing a single combatant's HP, conditions, and portrait.
 *
 * Used inside CombatView to display all participants in the current combat.
 * Clicking the card when `isTargetable` selects it as an attack target.
 */
export function CombatantCard({
  combatant,
  isCurrentTurn = false,
  isSelected = false,
  isTargetable = false,
  damageFlash,
  onClick,
  className,
}: CombatantCardProps) {
  const { name, hp, maxHp, isEnemy } = combatant;
  const isDead = hp <= 0;

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      animate={
        damageFlash
          ? {
              x: [0, -4, 4, -2, 0],
              backgroundColor: ["transparent", "rgba(239,68,68,0.3)", "transparent"],
            }
          : { x: 0 }
      }
      className={cn("relative", isTargetable && "cursor-pointer", className)}
      onClick={isTargetable ? onClick : undefined}
    >
      <PixelCard
        variant="selectable"
        selected={isSelected}
        className={cn(
          "p-2 rounded-none",
          "bg-[var(--surface)] border border-[var(--foreground-muted)]/30",
          isCurrentTurn &&
            "ring-2 ring-[var(--warning)] ring-offset-1 ring-offset-[var(--background)]",
          isSelected && "ring-2 ring-[var(--accent)]",
          isTargetable && "hover:border-[var(--accent)]/60",
          isDead && "opacity-50 grayscale"
        )}
      >
        <div className="flex items-center gap-2">
          {/* Portrait placeholder */}
          <PortraitPlaceholder name={name} isEnemy={isEnemy} isDead={isDead} />

          {/* Info column */}
          <div className="flex-1 min-w-0">
            {/* Name row */}
            <div className="flex items-center justify-between gap-1 mb-1">
              <span
                className={cn(
                  "text-[length:var(--typo-body)] font-pixel font-medium truncate",
                  isEnemy ? "text-[var(--error)]" : "text-[var(--info)]",
                  isDead && "line-through"
                )}
              >
                {name}
              </span>

              {isCurrentTurn && (
                <span
                  className={cn(
                    "flex-shrink-0",
                    typo.secondary,
                    "bg-[var(--warning)]/20 text-[var(--warning)] px-1 py-0.5 rounded-none border border-[var(--warning)]/30"
                  )}
                >
                  TURN
                </span>
              )}

              {isDead && (
                <span
                  className={cn(
                    "flex-shrink-0",
                    typo.secondary,
                    "bg-[var(--error)]/20 text-[var(--error)] px-1 py-0.5 rounded-none border border-[var(--error)]/30"
                  )}
                >
                  DEAD
                </span>
              )}
            </div>

            {/* HP bar */}
            <HPBar current={hp} max={maxHp} variant="compact" showValue={false} className="mb-1" />

            {/* HP numbers */}
            <span className="text-[9px] font-mono text-[var(--foreground-muted)]">
              {hp}/{maxHp} HP
            </span>
          </div>
        </div>

        {/* Target selection indicator */}
        {isSelected && (
          <div className={cn("mt-1.5", typo.secondary, "text-[var(--accent)] text-center")}>
            &#9654; TARGETED &#9664;
          </div>
        )}

        {/* Damage number flash */}
        {damageFlash && damageFlash > 0 && (
          <PixelMotion
            steps={4}
            duration="normal"
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 0, y: -16 }}
            className="absolute top-0 right-1 pointer-events-none"
          >
            <span className="text-[length:var(--typo-heading)] font-pixel font-bold text-[var(--error)]">
              -{damageFlash}
            </span>
          </PixelMotion>
        )}
      </PixelCard>
    </PixelMotion>
  );
}
