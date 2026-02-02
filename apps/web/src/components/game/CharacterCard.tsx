"use client";

import { PixelCard } from "@rpg-mcp/mythx-theme/motion";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import { cn } from "@/lib/utils";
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
          "p-2 bg-gray-800 rounded border",
          isCurrentTurn && "ring-2 ring-yellow-500",
          isDead && "opacity-50",
          onClick && "cursor-pointer",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <span className={cn("text-sm font-medium", isPlayer ? "text-blue-300" : "text-gray-300")}>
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
          "p-2 bg-gray-800 rounded-lg border border-gray-700",
          isCurrentTurn && "ring-2 ring-yellow-500",
          isDead && "opacity-50 grayscale",
          onClick && "cursor-pointer",
          className
        )}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span
            className={cn(
              "text-sm font-medium truncate",
              isPlayer ? "text-blue-300" : "text-gray-300"
            )}
          >
            {name}
          </span>
          <span className="text-xs text-gray-400">
            {hp}/{maxHp}
          </span>
        </div>

        <HPBar
          current={hp}
          max={maxHp}
          variant="compact"
          showValue={false}
          className="mb-1.5"
        />

        {/* Stress bar (compact variant) */}
        {showStress && stress && (
          <div className="mb-1.5">
            <StressBarCompact current={stress.current} max={stress.max} />
          </div>
        )}

        {conditions.length > 0 && (
          <ConditionList conditions={conditions} variant="icon-only" />
        )}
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
        "p-3 bg-gray-800 rounded-lg border border-gray-700",
        isCurrentTurn && "ring-2 ring-yellow-500 ring-offset-1 ring-offset-gray-900",
        isDead && "opacity-50 grayscale",
        onClick && "cursor-pointer",
        className
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          {/* Player/NPC indicator */}
          <div
            className={cn(
              "w-2 h-2 rounded-full",
              isPlayer ? "bg-blue-500" : "bg-gray-500"
            )}
          />
          <span
            className={cn(
              "font-medium",
              isPlayer ? "text-blue-200" : "text-gray-200"
            )}
          >
            {name}
          </span>
        </div>

        {/* Turn indicator */}
        {isCurrentTurn && (
          <span className="text-xs bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded">
            TURN
          </span>
        )}

        {/* Dead indicator */}
        {isDead && (
          <span className="text-xs bg-red-500/20 text-red-400 px-2 py-0.5 rounded">
            DEAD
          </span>
        )}
      </div>

      {/* HP Bar */}
      <HPBar current={hp} max={maxHp} className="mb-2" />

      {/* Stress bar (default variant) */}
      {showStress && stress && (
        <div className="mb-2">
          <div className="text-xs text-gray-500 mb-1">Stress</div>
          <StressBarCompact current={stress.current} max={stress.max} />
        </div>
      )}

      {/* Conditions */}
      {conditions.length > 0 && (
        <ConditionList conditions={conditions} variant="compact" />
      )}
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
      <div className={cn("text-gray-500 text-sm text-center py-4", className)}>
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
