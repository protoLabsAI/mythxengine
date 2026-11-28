"use client";

import { ConditionList } from "@mythxengine/glyphkit";
import type { CharacterSnapshot } from "@mythxengine/types";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { HPBar } from "./HPBar";
import { StressBarCompact } from "./StressBar";

/**
 * Props for CharacterDetailPanel component
 */
export interface CharacterDetailPanelProps {
  /** Character data */
  character: CharacterSnapshot;
  /** Whether it's this character's turn in combat */
  isMyTurn?: boolean;
  /** Whether to show the stress bar */
  showStress?: boolean;
  /** Visual variant */
  variant?: "default" | "compact";
  /** Additional CSS classes */
  className?: string;
}

/**
 * CharacterDetailPanel - Detailed view of a character for player sidebar
 *
 * Shows HP, stress (optionally), and conditions in a card layout.
 * Used primarily in PlayerView sidebar for the player's own character.
 *
 * Composes from:
 * - HPBar for health display
 * - StressBarCompact for stress tracking
 * - ConditionList for active conditions
 *
 * @example
 * ```tsx
 * <CharacterDetailPanel
 *   character={ownCharacter}
 *   isMyTurn={isMyTurn}
 *   showStress={true}
 * />
 * ```
 */
export function CharacterDetailPanel({
  character,
  isMyTurn = false,
  showStress = false,
  variant = "default",
  className,
}: CharacterDetailPanelProps) {
  const isCompact = variant === "compact";

  return (
    <div className={cn("rounded-none", pixelSurface, isCompact ? "p-3" : "p-4", className)}>
      {/* Header */}
      <div className={cn("flex items-center justify-between", isCompact ? "mb-2" : "mb-3")}>
        <h2
          className={cn(
            "font-medium text-[var(--foreground)]",
            isCompact ? "text-[length:var(--typo-title)]" : "text-[length:var(--typo-title)]"
          )}
        >
          {character.name}
        </h2>
        {isMyTurn && (
          <span className="text-[length:var(--typo-label)] bg-[var(--warning)]/20 text-[var(--warning)] px-2 py-1 rounded-none animate-pixel-pulse">
            YOUR TURN
          </span>
        )}
      </div>

      {/* HP */}
      <div className={isCompact ? "mb-2" : "mb-3"}>
        <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mb-1">
          Health
        </div>
        <HPBar current={character.hp} max={character.maxHp} />
      </div>

      {/* Stress (own character only) */}
      {showStress && character.stress && (
        <div className={isCompact ? "mb-2" : "mb-3"}>
          <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mb-1">
            Stress
          </div>
          <StressBarCompact current={character.stress.current} max={character.stress.max} />
        </div>
      )}

      {/* Conditions */}
      {character.conditions.length > 0 && (
        <div>
          <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] mb-1">
            Conditions
          </div>
          <ConditionList conditions={character.conditions} />
        </div>
      )}
    </div>
  );
}

/**
 * CharacterDetailPanelCompact - Minimal version for tight spaces
 */
export function CharacterDetailPanelCompact({
  character,
  isMyTurn,
  showStress,
  className,
}: Omit<CharacterDetailPanelProps, "variant">) {
  return (
    <CharacterDetailPanel
      character={character}
      isMyTurn={isMyTurn}
      showStress={showStress}
      variant="compact"
      className={className}
    />
  );
}
