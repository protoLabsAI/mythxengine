"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import type { CombatSnapshot, CombatantSnapshot } from "@mythxengine/types";
import { cn } from "@/lib/utils";
import { HPBarSimple } from "./HPBar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";

/**
 * Props for CombatStatus component
 */
export interface CombatStatusProps {
  /** Combat state */
  combat: CombatSnapshot;
  /** Click handler for combatant selection */
  onCombatantClick?: (combatant: CombatantSnapshot) => void;
  /** Currently selected combatant ID */
  selectedId?: string;
  /** Visual variant */
  variant?: "default" | "compact";
  /** Additional CSS classes */
  className?: string;
}

/**
 * Individual combatant row in the tracker
 */
interface CombatantRowProps {
  combatant: CombatantSnapshot;
  isCurrentTurn: boolean;
  isSelected: boolean;
  onClick?: () => void;
}

function CombatantRow({ combatant, isCurrentTurn, isSelected, onClick }: CombatantRowProps) {
  const { name, hp, maxHp, initiative, isEnemy } = combatant;
  const isDead = hp <= 0;

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      animate={isCurrentTurn ? { x: [0, 4, 0] } : { x: 0 }}
      whileHover={onClick ? { backgroundColor: "rgba(255,255,255,0.05)" } : undefined}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-2 py-1.5 rounded-none",
        // Turn indicator is semantic (yellow = active turn)
        isCurrentTurn && "bg-[var(--warning)]/10 border-l-4 border-[var(--warning)]",
        isSelected && !isCurrentTurn && "bg-[var(--info)]/10",
        isDead && "opacity-50",
        onClick && "cursor-pointer"
      )}
    >
      {/* Initiative */}
      <span className="w-6 text-center text-[length:var(--typo-label)] text-[var(--foreground-muted)] font-mono">
        {initiative}
      </span>

      {/* Name - colors are semantic (enemy vs player) */}
      <span
        className={cn(
          "flex-1 text-[length:var(--typo-heading)] font-pixel truncate",
          isEnemy ? "text-[var(--error)]" : "text-[var(--info)]",
          isDead && "line-through"
        )}
      >
        {name}
      </span>

      {/* HP */}
      <div className="w-16">
        <HPBarSimple current={hp} max={maxHp} />
      </div>
    </PixelMotion>
  );
}

/**
 * CombatStatus - Combat tracker component
 *
 * Shows initiative order with current turn highlight.
 * Uses combatVariants for turn change animations.
 *
 * @example
 * ```tsx
 * <CombatStatus
 *   combat={gameState.combat}
 *   onCombatantClick={handleSelect}
 * />
 * ```
 */
export function CombatStatus({
  combat,
  onCombatantClick,
  selectedId,
  variant = "default",
  className,
}: CombatStatusProps) {
  const { active, round, currentTurnId, combatants } = combat;

  if (!active) {
    return (
      <div
        className={cn(
          "text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel text-center py-4",
          "border-2 border-dashed border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
      >
        No active combat
      </div>
    );
  }

  // Sort by initiative (descending)
  const sortedCombatants = [...combatants].sort((a, b) => b.initiative - a.initiative);

  return (
    <div
      className={cn(
        "bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30",
        variant === "default" ? "p-3" : "p-2",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2 pb-2">
        <Label variant="pixel" className="text-[var(--foreground)] font-medium">
          Combat
        </Label>
        {/* Round badge - semantic red for combat */}
        <Badge variant="error" size="sm">
          Round {round}
        </Badge>
      </div>
      <Separator className="mb-2" />

      {/* Combatant list */}
      <div className="flex flex-col gap-0.5">
        {sortedCombatants.map((combatant) => (
          <CombatantRow
            key={combatant.id}
            combatant={combatant}
            isCurrentTurn={combatant.id === currentTurnId}
            isSelected={combatant.id === selectedId}
            onClick={onCombatantClick ? () => onCombatantClick(combatant) : undefined}
          />
        ))}
      </div>

      {/* Footer with current turn info - semantic yellow for active turn */}
      {currentTurnId && (
        <>
          <Separator className="mt-2" />
          <div className="pt-2 flex items-center gap-2">
            <Label variant="pixel" className="text-[10px]">
              Current turn:
            </Label>
            <span className="text-[length:var(--typo-body)] font-pixel text-[var(--warning)] font-medium">
              {combatants.find((c) => c.id === currentTurnId)?.name ?? "Unknown"}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * CombatStatusCompact - Minimal combat status display
 */
export function CombatStatusCompact({
  combat,
  className,
}: Pick<CombatStatusProps, "combat" | "className">) {
  if (!combat.active) return null;

  const currentCombatant = combat.combatants.find((c) => c.id === combat.currentTurnId);

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 px-2 py-1 rounded-none",
        "bg-[var(--error)]/10 text-[var(--error)] text-[length:var(--typo-body)] font-pixel border border-[var(--error)]/30",
        className
      )}
    >
      <span className="font-medium">Round {combat.round}</span>
      <span className="text-[var(--foreground-muted)]">|</span>
      <span>{currentCombatant?.name ?? "Unknown"}&apos;s turn</span>
    </div>
  );
}
