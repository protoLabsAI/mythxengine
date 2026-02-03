"use client";

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import { NavigableList } from "@/components/nav";
import { HPBarSimple } from "@/components/game/HPBar";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import { useKeyboardNav } from "@/hooks";

/**
 * Extended character snapshot with optional display fields
 */
interface ExtendedCharacterSnapshot extends CharacterSnapshot {
  class?: string;
}

/**
 * Party member row component
 */
interface PartyMemberRowProps {
  character: ExtendedCharacterSnapshot;
  index: number;
  isSelected: boolean;
  isLeader: boolean;
  onSelect?: () => void;
}

function PartyMemberRow({
  character,
  index,
  isSelected,
  isLeader,
}: PartyMemberRowProps) {
  const isDead = character.hp <= 0;

  return (
    <div
      className={cn(
        "flex items-center gap-3 p-3",
        "bg-[var(--surface)] border-2",
        isSelected
          ? "border-[var(--accent)]"
          : "border-[var(--foreground-muted)]/30",
        isDead && "opacity-50"
      )}
    >
      {/* Index badge */}
      <span className="font-pixel text-xs text-[var(--foreground-muted)] w-6">
        [{index + 1}]
      </span>

      {/* Selection indicator */}
      <span
        className={cn(
          "text-xs",
          isSelected ? "text-[var(--accent)]" : "text-transparent"
        )}
      >
        ▸
      </span>

      {/* Character info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-pixel text-sm text-[var(--foreground)] truncate">
            {character.name}
          </span>
          {character.class && (
            <span className="font-pixel text-xs text-[var(--foreground-muted)]">
              ({character.class})
            </span>
          )}
        </div>
      </div>

      {/* HP Bar */}
      <div className="w-24">
        <HPBarSimple current={character.hp} max={character.maxHp} />
      </div>

      {/* Status badges */}
      <div className="flex items-center gap-2 w-20 justify-end">
        {isLeader && (
          <span className="font-pixel text-xs text-yellow-500 bg-yellow-500/20 px-2 py-0.5 border border-yellow-500/30">
            LEAD
          </span>
        )}
        {isDead && (
          <span className="font-pixel text-xs text-red-500 bg-red-500/20 px-2 py-0.5 border border-red-500/30">
            DEAD
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Props for PartyScreen component
 */
export interface PartyScreenProps {
  /** Array of party members */
  party: ExtendedCharacterSnapshot[];
  /** ID of the party leader */
  leaderId?: string;
  /** Selected character ID */
  selectedId?: string;
  /** Callback when character is selected */
  onSelectCharacter?: (character: ExtendedCharacterSnapshot) => void;
  /** Callback to view character details */
  onViewCharacter?: (character: ExtendedCharacterSnapshot) => void;
  /** Callback to switch party leader */
  onSwitchLeader?: (character: ExtendedCharacterSnapshot) => void;
  /** Callback for formation screen */
  onFormation?: () => void;
  /** Callback for back/close action */
  onBack?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Pixel-perfect container styles
 */
const pixelSurface =
  "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * PartyScreen - Party roster management screen
 *
 * Layout:
 * ```
 * ┌─────────────────────────────────────────┐
 * │  PARTY ROSTER                           │
 * │  [1] ▸ Aldric (Fighter) HP: ████ [LEAD] │
 * │  [2]   Mira (Cleric)    HP: ██████      │
 * │  [3]   Kai (Rogue)      HP: ████        │
 * ├─────────────────────────────────────────┤
 * │  [View] [Switch Lead] [Formation]       │
 * └─────────────────────────────────────────┘
 * ```
 *
 * @example
 * ```tsx
 * <PartyScreen
 *   party={characters}
 *   leaderId={partyLeader.id}
 *   onSelectCharacter={(char) => setSelected(char)}
 *   onViewCharacter={(char) => openCharacterScreen(char)}
 *   onSwitchLeader={(char) => setLeader(char)}
 *   onBack={() => closeScreen()}
 * />
 * ```
 */
export function PartyScreen({
  party,
  leaderId,
  selectedId,
  onSelectCharacter,
  onViewCharacter,
  onSwitchLeader,
  onFormation,
  onBack,
  className,
}: PartyScreenProps) {
  const [focusArea, setFocusArea] = useState<"roster" | "actions">("roster");
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(
    selectedId ?? party[0]?.id ?? null
  );

  const effectiveSelectedId = selectedId ?? internalSelectedId;
  const selectedCharacter = party.find((c) => c.id === effectiveSelectedId);
  const selectedIndex = party.findIndex((c) => c.id === effectiveSelectedId);

  // Action buttons
  const actions = [
    {
      id: "view",
      label: "View",
      enabled: !!selectedCharacter,
      action: () => selectedCharacter && onViewCharacter?.(selectedCharacter),
    },
    {
      id: "lead",
      label: "Switch Lead",
      enabled: !!selectedCharacter && selectedCharacter.id !== leaderId,
      action: () => selectedCharacter && onSwitchLeader?.(selectedCharacter),
    },
    {
      id: "formation",
      label: "Formation",
      enabled: !!onFormation,
      action: () => onFormation?.(),
    },
  ];

  const [selectedAction, setSelectedAction] = useState(0);
  const { handleKeyDown: actionKeyDown, getItemProps: getActionProps } =
    useKeyboardNav({
      items: actions.length,
      orientation: "horizontal",
      enabled: focusArea === "actions",
      onSelect: (index) => {
        const action = actions[index];
        if (action?.enabled) {
          action.action();
        }
      },
      onBack: () => setFocusArea("roster"),
    });

  const handleSelectCharacter = useCallback(
    (character: CharacterSnapshot) => {
      setInternalSelectedId(character.id);
      onSelectCharacter?.(character);
      setFocusArea("actions");
      setSelectedAction(0);
    },
    [onSelectCharacter]
  );

  return (
    <div className={cn("flex flex-col h-full", className)}>
      {/* Header */}
      <header className={cn(pixelSurface, "p-4 mb-4")}>
        <div className="flex items-center justify-between">
          <h2 className="font-pixel text-lg text-[var(--foreground)]">
            PARTY ROSTER
          </h2>
          <span className="font-pixel text-xs text-[var(--foreground-muted)]">
            {party.length} member{party.length !== 1 ? "s" : ""}
          </span>
        </div>
      </header>

      {/* Roster List */}
      <section className={cn(pixelSurface, "p-4 flex-1 overflow-auto")}>
        <NavigableList
          items={party}
          keyExtractor={(c) => c.id}
          renderItem={(character, { isSelected, itemProps, setRef }) => (
            <button
              ref={setRef as React.Ref<HTMLButtonElement>}
              type="button"
              tabIndex={itemProps.tabIndex}
              onClick={() => handleSelectCharacter(character)}
              onFocus={itemProps.onFocus}
              className="w-full text-left focus:outline-none"
            >
              <PartyMemberRow
                character={character}
                index={party.indexOf(character)}
                isSelected={isSelected || character.id === effectiveSelectedId}
                isLeader={character.id === leaderId}
              />
            </button>
          )}
          onSelect={(character) => handleSelectCharacter(character)}
          onBack={() => onBack?.()}
          enabled={focusArea === "roster"}
          initialIndex={selectedIndex >= 0 ? selectedIndex : 0}
          gap="sm"
          emptyMessage="No party members"
        />
      </section>

      {/* Action Bar */}
      <footer
        className={cn(pixelSurface, "p-4 mt-4")}
        onKeyDown={actionKeyDown}
      >
        <div className="flex items-center justify-end gap-2">
          {actions.map((action, index) => {
            const props = getActionProps(index);
            return (
              <PixelButton
                key={action.id}
                variant={action.enabled ? "default" : "ghost"}
                disabled={!action.enabled}
                tabIndex={props.tabIndex}
                onClick={() => action.enabled && action.action()}
                className={cn(
                  focusArea === "actions" &&
                    selectedAction === index &&
                    "ring-2 ring-[var(--accent)]"
                )}
              >
                {action.label}
              </PixelButton>
            );
          })}
        </div>
      </footer>

      {/* Navigation hint */}
      <div className="text-center mt-4">
        <p className="font-pixel text-xs text-[var(--foreground-muted)]">
          ↑↓ or W/S to navigate • Enter to select • Esc to back
        </p>
      </div>
    </div>
  );
}

export default PartyScreen;
