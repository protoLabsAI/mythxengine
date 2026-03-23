"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import type { CombatantSnapshot } from "@rpg-mcp/types";
import { cn } from "@/lib/utils";

/**
 * Props for TurnOrderBar component
 */
export interface TurnOrderBarProps {
  /** Ordered list of combatants (sorted by initiative) */
  combatants: CombatantSnapshot[];
  /** ID of the combatant whose turn it currently is */
  currentTurnId: string | null;
  /** Round number */
  round: number;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Individual pip in the turn order bar
 */
function TurnPip({
  combatant,
  isCurrent,
}: {
  combatant: CombatantSnapshot;
  isCurrent: boolean;
}) {
  const isDead = combatant.hp <= 0;

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      animate={isCurrent ? { y: [0, -3, 0] } : { y: 0 }}
      className={cn(
        "flex flex-col items-center gap-0.5 px-2 py-1 rounded-none min-w-[48px]",
        isCurrent && "bg-[var(--warning)]/15 border border-[var(--warning)]/50",
        !isCurrent && "border border-[var(--foreground-muted)]/20",
        isDead && "opacity-40"
      )}
    >
      {/* Initiative badge */}
      <span className="text-[9px] font-mono text-[var(--foreground-muted)]">
        {combatant.initiative}
      </span>

      {/* Name */}
      <span
        className={cn(
          "text-[9px] font-pixel truncate max-w-[56px] text-center",
          isCurrent && "text-[var(--warning)]",
          !isCurrent && combatant.isEnemy && "text-[var(--error)]",
          !isCurrent && !combatant.isEnemy && "text-[var(--info)]",
          isDead && "line-through"
        )}
        title={combatant.name}
      >
        {combatant.name}
      </span>

      {/* Current turn arrow */}
      {isCurrent && (
        <span className="text-[8px] text-[var(--warning)]">&#9650;</span>
      )}
    </PixelMotion>
  );
}

/**
 * TurnOrderBar — Horizontal strip showing initiative order with current turn highlighted.
 *
 * Sorted descending by initiative. The active combatant pulses with a warning-color
 * highlight. Dead combatants are faded with strikethrough.
 */
export function TurnOrderBar({
  combatants,
  currentTurnId,
  round,
  className,
}: TurnOrderBarProps) {
  const sorted = [...combatants].sort((a, b) => b.initiative - a.initiative);

  return (
    <div
      className={cn(
        "flex items-center gap-1 px-3 py-2 overflow-x-auto",
        "bg-[var(--surface)] border-b-2 border-[var(--foreground-muted)]/30",
        className
      )}
      style={{ scrollbarWidth: "none" }}
    >
      {/* Round indicator */}
      <div
        className={cn(
          "flex-shrink-0 flex flex-col items-center justify-center px-2 py-1 mr-2",
          "bg-[var(--error)]/15 border border-[var(--error)]/40"
        )}
      >
        <span className="text-[8px] font-pixel text-[var(--error)] uppercase tracking-wide">
          Round
        </span>
        <span className="text-sm font-pixel font-bold text-[var(--error)]">
          {round}
        </span>
      </div>

      {/* Divider */}
      <div
        className="flex-shrink-0 w-px self-stretch"
        style={{ background: "var(--foreground-muted)", opacity: 0.3 }}
      />

      {/* Turn pips */}
      <div className="flex items-center gap-1 flex-nowrap pl-1">
        {sorted.map((combatant) => (
          <TurnPip
            key={combatant.id}
            combatant={combatant}
            isCurrent={combatant.id === currentTurnId}
          />
        ))}
      </div>
    </div>
  );
}
