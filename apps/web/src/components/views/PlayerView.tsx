"use client";

import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import {
  CharacterCard,
  CombatStatusCompact,
  TimeTrackerInline,
  ConditionList,
  HPBar,
} from "@/components/game";
import { InterruptOverlay } from "@/components/interrupts";
import { cn } from "@/lib/utils";

/**
 * Props for PlayerView component
 */
export interface PlayerViewProps {
  /** Session ID */
  sessionId: string;
  /** Player's character ID (if assigned) */
  characterId?: string;
  /** Chat component to render */
  chatComponent?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Character detail panel for player's own character
 */
export function CharacterDetailPanel({
  character,
  isMyTurn,
}: {
  character: CharacterSnapshot;
  isMyTurn: boolean;
}) {
  return (
    <div className="p-4 bg-gray-800/50 rounded-lg border border-gray-700">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-medium text-blue-200">{character.name}</h2>
        {isMyTurn && (
          <span className="text-xs bg-yellow-500/20 text-yellow-400 px-2 py-1 rounded animate-pulse">
            YOUR TURN
          </span>
        )}
      </div>

      {/* HP */}
      <div className="mb-3">
        <div className="text-xs text-gray-500 mb-1">Health</div>
        <HPBar current={character.hp} max={character.maxHp} />
      </div>

      {/* Conditions */}
      {character.conditions.length > 0 && (
        <div>
          <div className="text-xs text-gray-500 mb-1">Conditions</div>
          <ConditionList conditions={character.conditions} />
        </div>
      )}
    </div>
  );
}

/**
 * Party view showing other player characters
 */
function PartyPanel({
  characters,
  ownCharacterId,
  currentTurnId,
}: {
  characters: CharacterSnapshot[];
  ownCharacterId?: string;
  currentTurnId?: string | null;
}) {
  const partyMembers = characters.filter(
    (c) => c.isPlayer && c.id !== ownCharacterId
  );

  if (partyMembers.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      <h3 className="text-xs text-gray-500 uppercase">Party</h3>
      {partyMembers.map((character) => (
        <CharacterCard
          key={character.id}
          character={character}
          isCurrentTurn={character.id === currentTurnId}
          variant="mini"
        />
      ))}
    </div>
  );
}

/**
 * PlayerView - Player-focused view
 *
 * Shows own character prominently, with limited visibility
 * of other characters and no NPC controls.
 *
 * Features:
 * - Own character in detail
 * - Party members visible (limited info)
 * - Combat status (own actions only)
 * - Interrupt forms for input
 * - Full chat participation
 */
export function PlayerView({
  characterId,
  chatComponent,
  className,
}: PlayerViewProps) {
  const { state, getCharacter } = useGameState();
  const { isConnected } = useEventBusContext();

  const { characters, combat, time } = state;
  const ownCharacter = characterId ? getCharacter(characterId) : undefined;
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  return (
    <div className={cn("flex h-full", className)}>
      {/* Left sidebar - Character & Party */}
      <aside className="w-64 bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
          <TimeTrackerInline time={time} />
          <div
            className={cn(
              "w-2 h-2 rounded-full",
              isConnected ? "bg-green-500" : "bg-red-500"
            )}
          />
        </div>

        {/* Combat status */}
        {combat && combat.active && (
          <div className="px-3 py-2 border-b border-gray-800">
            <CombatStatusCompact combat={combat} />
          </div>
        )}

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {/* Own character */}
          {ownCharacter ? (
            <CharacterDetailPanel character={ownCharacter} isMyTurn={isMyTurn} />
          ) : (
            <div className="text-center py-4 text-gray-500 text-sm">
              No character assigned
            </div>
          )}

          {/* Party members */}
          <PartyPanel
            characters={characters}
            ownCharacterId={characterId}
            currentTurnId={combat?.currentTurnId}
          />
        </div>
      </aside>

      {/* Main content - Chat */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {chatComponent ?? (
          <div className="flex-1 flex items-center justify-center text-gray-500">
            Chat interface goes here
          </div>
        )}
      </main>

      {/* Interrupt overlay */}
      <InterruptOverlay />
    </div>
  );
}
