"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import type { CombatSnapshot, CombatantSnapshot } from "@rpg-mcp/types";
import { cn } from "@/lib/utils";
import { HPBarSimple } from "./HPBar";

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

function CombatantRow({
  combatant,
  isCurrentTurn,
  isSelected,
  onClick,
}: CombatantRowProps) {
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
        "flex items-center gap-2 px-2 py-1.5 rounded transition-colors",
        isCurrentTurn && "bg-yellow-500/10 border-l-2 border-yellow-500",
        isSelected && !isCurrentTurn && "bg-blue-500/10",
        isDead && "opacity-50",
        onClick && "cursor-pointer"
      )}
    >
      {/* Initiative */}
      <span className="w-6 text-center text-xs text-gray-500 font-mono">
        {initiative}
      </span>

      {/* Name */}
      <span
        className={cn(
          "flex-1 text-sm truncate",
          isEnemy ? "text-red-300" : "text-blue-300",
          isDead && "line-through"
        )}
      >
        {name}
      </span>

      {/* HP */}
      <div className="w-16">
        <HPBarSimple current={hp} max={maxHp} />
      </div>

      {/* Current turn indicator */}
      {isCurrentTurn && (
        <PixelMotion
          animate={{ opacity: [1, 0.5, 1] }}
          transition={{ repeat: Infinity, duration: 1 }}
          className="w-2 h-2 rounded-full bg-yellow-500"
        />
      )}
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
          "text-gray-500 text-sm text-center py-4",
          "border border-dashed border-gray-700 rounded-lg",
          className
        )}
      >
        No active combat
      </div>
    );
  }

  // Sort by initiative (descending)
  const sortedCombatants = [...combatants].sort(
    (a, b) => b.initiative - a.initiative
  );

  return (
    <div
      className={cn(
        "bg-gray-800/50 rounded-lg border border-gray-700",
        variant === "default" ? "p-3" : "p-2",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2 pb-2 border-b border-gray-700">
        <span className="text-sm font-medium text-gray-300">Combat</span>
        <span className="text-xs bg-red-500/20 text-red-400 px-2 py-0.5 rounded">
          Round {round}
        </span>
      </div>

      {/* Combatant list */}
      <div className="flex flex-col gap-0.5">
        {sortedCombatants.map((combatant) => (
          <CombatantRow
            key={combatant.id}
            combatant={combatant}
            isCurrentTurn={combatant.id === currentTurnId}
            isSelected={combatant.id === selectedId}
            onClick={
              onCombatantClick ? () => onCombatantClick(combatant) : undefined
            }
          />
        ))}
      </div>

      {/* Footer with current turn info */}
      {currentTurnId && (
        <div className="mt-2 pt-2 border-t border-gray-700">
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500">Current turn:</span>
            <span className="text-xs text-yellow-400 font-medium">
              {combatants.find((c) => c.id === currentTurnId)?.name ?? "Unknown"}
            </span>
          </div>
        </div>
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

  const currentCombatant = combat.combatants.find(
    (c) => c.id === combat.currentTurnId
  );

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 px-2 py-1 rounded",
        "bg-red-500/10 text-red-400 text-xs",
        className
      )}
    >
      <span className="font-medium">Round {combat.round}</span>
      <span className="text-gray-500">|</span>
      <span>
        {currentCombatant?.name ?? "Unknown"}&apos;s turn
      </span>
    </div>
  );
}
