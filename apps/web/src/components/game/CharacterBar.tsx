"use client";

import { useState } from "react";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import { cn } from "@/lib/utils";
import { pixelSurface, pixelSurfaceInteractive } from "@/lib/styles";
import { HPBar } from "./HPBar";
import { StressBarCompact } from "./StressBar";
import { ConditionBadge } from "./ConditionBadge";
import { CharacterDetailPanel } from "./CharacterDetailPanel";

// ============================================================================
// Helpers
// ============================================================================

/**
 * Get the primary equipped weapon name for display.
 * Supports both narrative (weapons string array) and itemized (item objects) modes.
 */
function getEquippedWeaponName(character: CharacterSnapshot): string | null {
  const inventory = character.inventory;
  if (!inventory) return null;

  if (inventory.mode === "narrative" && inventory.narrative) {
    const weapons = inventory.narrative.weapons;
    return weapons.length > 0 ? weapons[0] : null;
  }

  if (inventory.mode === "itemized") {
    const mainHandId = inventory.equipped.mainHand;
    if (mainHandId) {
      const item = inventory.items.find((i) => i.id === mainHandId);
      return item ? item.name : null;
    }
  }

  return null;
}

// ============================================================================
// Portrait
// ============================================================================

/**
 * Pixel-art portrait placeholder — used when no portrait image is available.
 * Shows character initial in a pixel-styled square.
 */
function PortraitPlaceholder({
  name,
  isPlayer,
  size,
}: {
  name: string;
  isPlayer: boolean;
  size: "large" | "small";
}) {
  const sizeClasses = size === "large" ? "w-16 h-16" : "w-10 h-10";
  const textClasses = size === "large" ? "text-xl font-pixel" : "text-sm font-pixel";

  return (
    <div
      className={cn(
        sizeClasses,
        "rounded-none flex items-center justify-center border-2 flex-shrink-0",
        isPlayer
          ? "border-[var(--info)] bg-[var(--info)]/10"
          : "border-[var(--foreground-muted)]/40 bg-[var(--surface)]"
      )}
      aria-hidden
    >
      <span
        className={cn(textClasses, isPlayer ? "text-[var(--info)]" : "text-[var(--foreground-secondary)]")}
      >
        {name.charAt(0).toUpperCase()}
      </span>
    </div>
  );
}

/**
 * Portrait image with pixel placeholder fallback
 */
function Portrait({
  character,
  portraitUrl,
  size,
}: {
  character: CharacterSnapshot;
  portraitUrl?: string;
  size: "large" | "small";
}) {
  const sizeClasses = size === "large" ? "w-16 h-16" : "w-10 h-10";

  if (portraitUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={portraitUrl}
        alt={character.name}
        className={cn(sizeClasses, "rounded-none object-cover border-2 flex-shrink-0", "border-[var(--foreground-muted)]/30")}
      />
    );
  }

  return <PortraitPlaceholder name={character.name} isPlayer={character.isPlayer} size={size} />;
}

// ============================================================================
// PlayerCharacterPanel
// ============================================================================

/**
 * Props for PlayerCharacterPanel
 */
export interface PlayerCharacterPanelProps {
  /** Player character snapshot */
  character: CharacterSnapshot;
  /** Optional portrait image URL */
  portraitUrl?: string;
  /** Whether this character is selected (detail panel open) */
  isSelected?: boolean;
  /** Click handler to open detail panel */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * PlayerCharacterPanel — Prominent display of the player's character.
 *
 * Shows portrait, name, HP bar, stress bar (if available),
 * up to 3 condition badges, and equipped weapon name.
 * Clicking opens the character detail panel.
 */
export function PlayerCharacterPanel({
  character,
  portraitUrl,
  isSelected = false,
  onClick,
  className,
}: PlayerCharacterPanelProps) {
  const weaponName = getEquippedWeaponName(character);
  const isDead = character.hp <= 0;
  const visibleConditions = character.conditions.slice(0, 3);
  const extraConditions = character.conditions.length - visibleConditions.length;

  return (
    <div
      className={cn(
        pixelSurfaceInteractive,
        "p-2 flex flex-col gap-1.5 cursor-pointer w-20 flex-shrink-0",
        isSelected && "border-[var(--primary)] ring-1 ring-[var(--primary)]/30",
        isDead && "opacity-50 grayscale",
        className
      )}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onClick?.(); }}
      aria-label={`Open details for ${character.name}`}
      aria-pressed={isSelected}
    >
      {/* Portrait */}
      <div className="flex justify-center">
        <Portrait character={character} portraitUrl={portraitUrl} size="large" />
      </div>

      {/* Name */}
      <div className="text-center">
        <span
          className="font-pixel text-[9px] uppercase tracking-wider truncate block"
          style={{ color: "var(--info)" }}
          title={character.name}
        >
          {character.name}
        </span>
      </div>

      {/* HP Bar */}
      <div>
        <HPBar
          current={character.hp}
          max={character.maxHp}
          variant="mini"
          showValue={false}
          className="w-full"
        />
        <span
          className="font-pixel text-[8px] block text-center mt-0.5"
          style={{ color: "var(--foreground-muted)" }}
        >
          {character.hp}/{character.maxHp}
        </span>
      </div>

      {/* Stress Bar (if available) */}
      {character.stress && (
        <StressBarCompact
          current={character.stress.current}
          max={character.stress.max}
          className="justify-center"
        />
      )}

      {/* Conditions */}
      {visibleConditions.length > 0 && (
        <div className="flex flex-wrap gap-0.5 justify-center">
          {visibleConditions.map((condition) => (
            <ConditionBadge
              key={condition}
              name={condition}
              variant="icon-only"
            />
          ))}
          {extraConditions > 0 && (
            <span
              className="font-pixel text-[8px]"
              style={{ color: "var(--foreground-muted)" }}
              title={character.conditions.slice(3).join(", ")}
            >
              +{extraConditions}
            </span>
          )}
        </div>
      )}

      {/* Equipped Weapon */}
      {weaponName && (
        <div
          className="text-center font-pixel text-[7px] truncate"
          style={{ color: "var(--foreground-muted)" }}
          title={weaponName}
        >
          ⚔ {weaponName}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PartyMemberPanel
// ============================================================================

/**
 * Props for PartyMemberPanel
 */
export interface PartyMemberPanelProps {
  /** Party member character snapshot */
  character: CharacterSnapshot;
  /** Optional portrait image URL */
  portraitUrl?: string;
  /** Whether this character is selected */
  isSelected?: boolean;
  /** Click handler to open detail panel */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * PartyMemberPanel — Compact display of a party member.
 *
 * Shows small portrait, name, HP bar, and conditions (icon-only).
 * Clicking opens the character detail panel.
 */
export function PartyMemberPanel({
  character,
  portraitUrl,
  isSelected = false,
  onClick,
  className,
}: PartyMemberPanelProps) {
  const isDead = character.hp <= 0;
  const visibleConditions = character.conditions.slice(0, 2);

  return (
    <div
      className={cn(
        pixelSurfaceInteractive,
        "p-1.5 flex flex-col gap-1 cursor-pointer w-14 flex-shrink-0",
        isSelected && "border-[var(--primary)] ring-1 ring-[var(--primary)]/30",
        isDead && "opacity-50 grayscale",
        className
      )}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onClick?.(); }}
      aria-label={`Open details for ${character.name}`}
      aria-pressed={isSelected}
    >
      {/* Portrait */}
      <div className="flex justify-center">
        <Portrait character={character} portraitUrl={portraitUrl} size="small" />
      </div>

      {/* Name */}
      <div className="text-center">
        <span
          className="font-pixel text-[8px] uppercase tracking-wider truncate block"
          style={{ color: isDead ? "var(--error)" : "var(--foreground-secondary)" }}
          title={character.name}
        >
          {character.name}
        </span>
      </div>

      {/* HP Bar */}
      <HPBar
        current={character.hp}
        max={character.maxHp}
        variant="mini"
        showValue={false}
        className="w-full"
      />

      {/* Conditions (icon-only) */}
      {visibleConditions.length > 0 && (
        <div className="flex gap-0.5 justify-center flex-wrap">
          {visibleConditions.map((condition) => (
            <ConditionBadge
              key={condition}
              name={condition}
              variant="icon-only"
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// CharacterBar
// ============================================================================

/**
 * Props for CharacterBar
 */
export interface CharacterBarProps {
  /** Player character ID */
  characterId: string;
  /** Player character snapshot */
  character?: CharacterSnapshot;
  /** Party member snapshots */
  partyMembers?: CharacterSnapshot[];
  /** Additional CSS classes */
  className?: string;
}

/**
 * CharacterBar — Persistent character display that flanks the scene.
 *
 * Layout:
 * - Player character panel on the left (prominent)
 * - Party members stacked below the player on the left column
 * - Clicking a character opens a detail panel (inline overlay)
 *
 * Always visible. Updates in real-time from CharacterSnapshot state.
 *
 * @example
 * ```tsx
 * <CharacterBar
 *   characterId={characterId}
 *   character={myCharacter}
 *   partyMembers={partyMembers}
 * />
 * ```
 */
export function CharacterBar({
  characterId,
  character,
  partyMembers = [],
  className,
}: CharacterBarProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleSelect = (id: string) => {
    setSelectedId((prev) => (prev === id ? null : id));
  };

  // The selected character (player or party member)
  const selectedCharacter =
    selectedId === characterId
      ? character
      : partyMembers.find((m) => m.id === selectedId);

  return (
    <div className={cn("flex flex-col gap-2 h-full overflow-y-auto", className)}>
      {/* Player Character */}
      {character && (
        <PlayerCharacterPanel
          character={character}
          isSelected={selectedId === characterId}
          onClick={() => handleSelect(characterId)}
        />
      )}

      {/* Party Members */}
      {partyMembers.map((member) => (
        <PartyMemberPanel
          key={member.id}
          character={member}
          isSelected={selectedId === member.id}
          onClick={() => handleSelect(member.id)}
        />
      ))}

      {/* Detail Panel — shown below the character list when a character is selected */}
      {selectedCharacter && (
        <div className="mt-1">
          <CharacterDetailPanel
            character={selectedCharacter}
            showStress={true}
            variant="compact"
          />
        </div>
      )}
    </div>
  );
}
