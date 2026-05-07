"use client";

import { PixelCard } from "@mythxengine/mythx-theme/motion";
import type { CharacterSnapshot } from "@mythxengine/types";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { HPBar, HPBarSimple } from "./HPBar";
import { ConditionList } from "./ConditionBadge";
import { StressBarCompact } from "./StressBar";

/**
 * Props for CharacterCard component
 */
export interface CharacterCardProps {
  /** Character data */
  character: CharacterSnapshot;
  /** Whether this character's turn in combat */
  isCurrentTurn?: boolean;
  /** Whether the card is selected */
  isSelected?: boolean;
  /** Visual variant */
  variant?: "default" | "compact" | "mini";
  /** Whether to show stress bar (when character has stress data) */
  showStress?: boolean;
  /** Click handler */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * CharacterCard - Display character with HP and conditions
 *
 * Uses PixelCard from mythx-theme for hover/select animations.
 *
 * @example
 * ```tsx
 * <CharacterCard
 *   character={character}
 *   isCurrentTurn={combat?.currentTurnId === character.id}
 *   onClick={() => selectCharacter(character.id)}
 * />
 * ```
 */
export function CharacterCard({
  character,
  isCurrentTurn = false,
  isSelected = false,
  variant = "default",
  showStress = false,
  onClick,
  className,
}: CharacterCardProps) {
  const { name, hp, maxHp, conditions, isPlayer, stress } = character;
  const isDead = hp <= 0;

  if (variant === "mini") {
    return (
      <PixelCard
        variant="selectable"
        selected={isSelected}
        onClick={onClick}
        className={cn(
          "p-2 rounded-none",
          pixelSurface,
          isCurrentTurn && "ring-2 ring-[var(--warning)]",
          isDead && "opacity-50",
          onClick && "cursor-pointer",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "text-[length:var(--typo-heading)] font-medium font-pixel",
              isPlayer ? "text-[var(--info)]" : "text-[var(--foreground)]"
            )}
          >
            {name}
          </span>
          <HPBarSimple current={hp} max={maxHp} className="flex-1" />
        </div>
      </PixelCard>
    );
  }

  if (variant === "compact") {
    return (
      <PixelCard
        variant="selectable"
        selected={isSelected}
        onClick={onClick}
        className={cn(
          "p-2 rounded-none",
          pixelSurface,
          isCurrentTurn && "ring-2 ring-[var(--warning)]",
          isDead && "opacity-50 grayscale",
          onClick && "cursor-pointer",
          className
        )}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span
            className={cn(
              "text-[length:var(--typo-heading)] font-medium font-pixel truncate",
              isPlayer ? "text-[var(--info)]" : "text-[var(--foreground)]"
            )}
          >
            {name}
          </span>
          <span className="text-[length:var(--typo-label)] font-mono text-[var(--foreground-secondary)]">
            {hp}/{maxHp}
          </span>
        </div>

        <HPBar current={hp} max={maxHp} variant="compact" showValue={false} className="mb-1.5" />

        {/* Stress bar (compact variant) */}
        {showStress && stress && (
          <div className="mb-1.5">
            <StressBarCompact current={stress.current} max={stress.max} />
          </div>
        )}

        {conditions.length > 0 && <ConditionList conditions={conditions} variant="icon-only" />}
      </PixelCard>
    );
  }

  // Default variant
  return (
    <PixelCard
      variant="selectable"
      selected={isSelected}
      onClick={onClick}
      className={cn(
        "p-3 rounded-none",
        pixelSurface,
        isCurrentTurn &&
          "ring-2 ring-[var(--warning)] ring-offset-1 ring-offset-[var(--background)]",
        isDead && "opacity-50 grayscale",
        onClick && "cursor-pointer",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          {/* Player/NPC indicator - pixel square instead of circle */}
          <div
            className={cn(
              "w-2 h-2 rounded-none",
              isPlayer ? "bg-[var(--info)]" : "bg-[var(--foreground-muted)]"
            )}
          />
          <span
            className={cn(
              "font-medium font-pixel",
              isPlayer ? "text-[var(--info)]" : "text-[var(--foreground)]"
            )}
          >
            {name}
          </span>
        </div>

        {/* Turn indicator - semantic yellow */}
        {isCurrentTurn && (
          <span className="text-[length:var(--typo-body)] font-pixel bg-[var(--warning)]/20 text-[var(--warning)] px-2 py-0.5 rounded-none border border-[var(--warning)]/30">
            TURN
          </span>
        )}

        {/* Dead indicator - semantic red */}
        {isDead && (
          <span className="text-[length:var(--typo-body)] font-pixel bg-[var(--error)]/20 text-[var(--error)] px-2 py-0.5 rounded-none border border-[var(--error)]/30">
            DEAD
          </span>
        )}
      </div>

      {/* HP Bar */}
      <HPBar current={hp} max={maxHp} className="mb-2" />

      {/* Stress bar (default variant) */}
      {showStress && stress && (
        <div className="mb-2">
          <div className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] mb-1">
            Stress
          </div>
          <StressBarCompact current={stress.current} max={stress.max} />
        </div>
      )}

      {/* Conditions */}
      {conditions.length > 0 && <ConditionList conditions={conditions} variant="compact" />}
    </PixelCard>
  );
}

/**
 * CharacterCardList - Display multiple characters
 */
export interface CharacterCardListProps {
  /** Array of characters */
  characters: CharacterSnapshot[];
  /** ID of currently selected character */
  selectedId?: string;
  /** ID of character with current turn */
  currentTurnId?: string | null;
  /** Visual variant for all cards */
  variant?: CharacterCardProps["variant"];
  /** Whether to show stress bars on cards */
  showStress?: boolean;
  /** Click handler */
  onCharacterClick?: (character: CharacterSnapshot) => void;
  /** Additional CSS classes */
  className?: string;
}

export function CharacterCardList({
  characters,
  selectedId,
  currentTurnId,
  variant = "default",
  showStress = false,
  onCharacterClick,
  className,
}: CharacterCardListProps) {
  if (characters.length === 0) {
    return (
      <div
        className={cn(
          "text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel text-center py-4",
          className
        )}
      >
        No characters
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {characters.map((character) => (
        <CharacterCard
          key={character.id}
          character={character}
          isSelected={selectedId === character.id}
          isCurrentTurn={currentTurnId === character.id}
          variant={variant}
          showStress={showStress}
          onClick={onCharacterClick ? () => onCharacterClick(character) : undefined}
        />
      ))}
    </div>
  );
}
