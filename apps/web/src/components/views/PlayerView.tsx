"use client";

import { useCallback } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import {
  CharacterCard,
  CombatStatusCompact,
  TimeTrackerInline,
  ConditionList,
  HPBar,
  StressBarCompact,
  OutcomePanel,
  ControlModeSelector,
  AISuggestionsPanel,
} from "@/components/game";
import { useAISuggestions, useParticipantContext, useRpgAgent } from "@/hooks";
import { InterruptOverlay } from "@/components/interrupts";
import { cn } from "@/lib/utils";

/**
 * Props for PlayerView component
 */
export interface PlayerViewProps {
  /** Session ID */
  sessionId: string;
  /** World pack ID for agent context */
  worldId?: string;
  /** Player's character ID (if assigned) */
  characterId?: string;
  /** Chat component to render */
  chatComponent?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Character detail panel for player's own character
 * Shows HP, stress (for own character), and conditions
 */
export function CharacterDetailPanel({
  character,
  isMyTurn,
  showStress = false,
}: {
  character: CharacterSnapshot;
  isMyTurn: boolean;
  showStress?: boolean;
}) {
  return (
    <div className="p-4 bg-gray-800/50 rounded-lg border border-gray-700">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-medium text-blue-200">{character.name}</h2>
        {isMyTurn && (
          <span className="text-xs bg-yellow-500/20 text-yellow-400 px-2 py-1 rounded animate-pixel-pulse">
            YOUR TURN
          </span>
        )}
      </div>

      {/* HP */}
      <div className="mb-3">
        <div className="text-xs text-gray-500 mb-1">Health</div>
        <HPBar current={character.hp} max={character.maxHp} />
      </div>

      {/* Stress (own character only) */}
      {showStress && character.stress && (
        <div className="mb-3">
          <div className="text-xs text-gray-500 mb-1">Stress</div>
          <StressBarCompact current={character.stress.current} max={character.stress.max} />
        </div>
      )}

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
 * Note: Does NOT show stress (private information)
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
          showStress={false} // Stress is private - don't show for party members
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
 * - Own character in detail with stress
 * - Party members visible (limited info, no stress)
 * - Combat status (own actions only)
 * - Interrupt forms for input
 * - Full chat participation
 * - Right sidebar with own outcomes
 */
export function PlayerView({
  sessionId,
  worldId = "",
  characterId,
  chatComponent,
  className,
}: PlayerViewProps) {
  const { state, getCharacter, getParticipant, setControlMode } = useGameState();
  const { isConnected } = useEventBusContext();

  const { characters, combat, time, participants } = state;
  const ownCharacter = characterId ? getCharacter(characterId) : undefined;
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  // Find this player's participant settings - compute before hooks that depend on it
  // Use characterId as participantId, fallback to finding by character
  const myParticipant = characterId
    ? getParticipant(characterId) ?? participants.find((p) => p.characterId === characterId)
    : undefined;
  const controlMode = myParticipant?.controlMode ?? "manual";
  const participantId = myParticipant?.participantId ?? characterId ?? "player";

  // AI suggestions via CopilotKit frontend tools
  const { suggestions, isLoading: suggestionsLoading, clearSuggestions } = useAISuggestions(participantId);

  // Participant context - exposes control modes to the agent
  useParticipantContext();

  // Agent access for sending messages
  const { agent, runAgentWithContext } = useRpgAgent(sessionId, worldId);

  /**
   * Send accepted/modified suggestion to the agent as a user message.
   * The agent will process this as a player action.
   */
  const handleAcceptSuggestion = useCallback(
    (suggestionId: string, actionText?: string) => {
      const suggestion = suggestions.find((s) => s.id === suggestionId);
      if (!suggestion || !agent) return;

      const action = actionText ?? suggestion.action;
      const charName = ownCharacter?.name ?? "Player";
      console.log("[PlayerView] Sending accepted suggestion to agent:", action);

      // Add the action as a user message
      agent.addMessage({
        id: crypto.randomUUID(),
        role: "user" as const,
        content: `[${charName} Action] ${action}`,
      });

      // Run the agent to process the action
      runAgentWithContext();

      // Clear suggestions after sending
      clearSuggestions();
    },
    [suggestions, agent, runAgentWithContext, clearSuggestions, ownCharacter?.name]
  );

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
          {/* Own character with stress */}
          {ownCharacter ? (
            <CharacterDetailPanel
              character={ownCharacter}
              isMyTurn={isMyTurn}
              showStress={true}
            />
          ) : (
            <div className="text-center py-4 text-gray-500 text-sm">
              No character assigned
            </div>
          )}

          {/* Party members (no stress shown) */}
          <PartyPanel
            characters={characters}
            ownCharacterId={characterId}
            currentTurnId={combat?.currentTurnId}
          />
        </div>
      </aside>

      {/* Main content - Chat */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* AI Suggestions Panel (visible in assist mode) */}
        {controlMode === "assist" && (suggestions.length > 0 || suggestionsLoading) && (
          <div className="p-3 border-b border-gray-800">
            <AISuggestionsPanel
              suggestions={suggestions}
              isLoading={suggestionsLoading}
              onAccept={(id) => {
                console.log("[PlayerView] Accept suggestion:", id);
                handleAcceptSuggestion(id);
              }}
              onModify={(id, modified) => {
                console.log("[PlayerView] Modify suggestion:", id, modified);
                handleAcceptSuggestion(id, modified);
              }}
              onIgnore={() => {
                console.log("[PlayerView] Ignore suggestions");
                clearSuggestions();
              }}
            />
          </div>
        )}
        {chatComponent ?? (
          <div className="flex-1 flex items-center justify-center text-gray-500">
            Chat interface goes here
          </div>
        )}
      </main>

      {/* Right sidebar - Player's own outcomes */}
      <aside className="w-80 bg-gray-900 border-l border-gray-800 flex flex-col overflow-hidden">
        {/* Control Mode Selector */}
        <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
          <span className="text-[10px] text-gray-500 uppercase">AI Mode</span>
          <ControlModeSelector
            currentMode={controlMode}
            onChange={(mode) => setControlMode(participantId, mode)}
            canChangeMode={true}
            variant="compact"
          />
        </div>

        <OutcomePanel
          sessionId={sessionId}
          mode="player"
          playerId={characterId}
          maxOutcomes={5}
          className="flex-1"
        />
      </aside>

      {/* Interrupt overlay */}
      <InterruptOverlay />
    </div>
  );
}
