import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  CharacterCard,
  HPBar,
  ConditionList,
  CombatStatusCompact,
  TimeTrackerInline,
} from "../../apps/web/src/components/game";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import {
  mockParty,
  mockCombat,
  mockCombatInactive,
  mockTime,
  MockChat,
} from "./_decorators";

/**
 * PlayerView provides a focused view for players.
 * Shows their own character prominently, party members, and limited combat info.
 *
 * Note: The actual PlayerView requires GameStateContext. This story
 * demonstrates the layout using the underlying components.
 */
const meta: Meta = {
  title: "Views/PlayerView",
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj;

/**
 * Character detail panel for player's own character
 */
const CharacterDetailPanel = ({
  character,
  isMyTurn,
}: {
  character: CharacterSnapshot;
  isMyTurn: boolean;
}) => (
  <div className="p-4 bg-gray-800/50 rounded-lg border border-gray-700">
    <div className="flex items-center justify-between mb-3">
      <h2 className="text-lg font-medium text-blue-200">{character.name}</h2>
      {isMyTurn && (
        <span className="text-xs bg-yellow-500/20 text-yellow-400 px-2 py-1 rounded animate-pulse">
          YOUR TURN
        </span>
      )}
    </div>

    <div className="mb-3">
      <div className="text-xs text-gray-500 mb-1">Health</div>
      <HPBar current={character.hp} max={character.maxHp} />
    </div>

    {character.conditions.length > 0 && (
      <div>
        <div className="text-xs text-gray-500 mb-1">Conditions</div>
        <ConditionList conditions={character.conditions} />
      </div>
    )}
  </div>
);

/**
 * Party panel showing other characters
 */
const PartyPanel = ({
  characters,
  ownId,
  currentTurnId,
}: {
  characters: CharacterSnapshot[];
  ownId: string;
  currentTurnId?: string | null;
}) => {
  const others = characters.filter((c) => c.id !== ownId && c.isPlayer);
  if (others.length === 0) return null;

  return (
    <div className="space-y-2">
      <h3 className="text-xs text-gray-500 uppercase">Party</h3>
      {others.map((char) => (
        <CharacterCard
          key={char.id}
          character={char}
          isCurrentTurn={char.id === currentTurnId}
          variant="mini"
        />
      ))}
    </div>
  );
};

/**
 * Simulated Player View layout
 */
const PlayerViewLayout = ({
  character,
  party = mockParty,
  combat = mockCombatInactive,
  time = mockTime,
}: {
  character: CharacterSnapshot;
  party?: CharacterSnapshot[];
  combat?: typeof mockCombat | typeof mockCombatInactive;
  time?: typeof mockTime;
}) => {
  const isMyTurn = combat.active && combat.currentTurnId === character.id;

  return (
    <div className="flex h-screen bg-gray-900">
      {/* Left sidebar - Character & Party */}
      <aside className="w-80 bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
          <span className="text-xs text-gray-500 uppercase">Player View</span>
          <TimeTrackerInline time={time} />
        </div>

        {/* Combat status (if active) */}
        {combat.active && (
          <div className="px-3 py-2 border-b border-gray-800">
            <CombatStatusCompact combat={combat} />
          </div>
        )}

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* Own character */}
          <CharacterDetailPanel character={character} isMyTurn={isMyTurn} />

          {/* Party members */}
          <PartyPanel
            characters={party}
            ownId={character.id}
            currentTurnId={combat.active ? combat.currentTurnId : null}
          />
        </div>
      </aside>

      {/* Main content - Chat */}
      <main className="flex-1 flex flex-col p-4">
        <MockChat />
      </main>
    </div>
  );
};

/**
 * Default player view (exploration)
 */
export const Default: Story = {
  render: () => (
    <PlayerViewLayout
      character={mockParty[0]}
      party={mockParty}
    />
  ),
};

/**
 * Player view in combat (not your turn)
 */
export const InCombat: Story = {
  render: () => (
    <PlayerViewLayout
      character={mockParty[0]}
      party={mockParty}
      combat={mockCombat}
    />
  ),
};

/**
 * Player view when it's your turn
 */
export const YourTurn: Story = {
  render: () => (
    <PlayerViewLayout
      character={mockParty[1]} // Theron - who has the turn in mockCombat
      party={mockParty}
      combat={mockCombat}
    />
  ),
};

/**
 * Player view with wounded character
 */
export const Wounded: Story = {
  render: () => (
    <PlayerViewLayout
      character={{
        ...mockParty[0],
        hp: 15,
        conditions: ["poisoned", "frightened"],
      }}
      party={mockParty}
      combat={mockCombatInactive}
    />
  ),
};

/**
 * Player view with many conditions
 */
export const ManyConditions: Story = {
  render: () => (
    <PlayerViewLayout
      character={{
        ...mockParty[0],
        conditions: ["hasted", "blessed", "invisible", "concentrating", "protected"],
      }}
      party={mockParty}
    />
  ),
};

/**
 * Critical health situation
 */
export const CriticalHealth: Story = {
  render: () => (
    <PlayerViewLayout
      character={{
        ...mockParty[0],
        hp: 5,
        conditions: ["bleeding", "prone"],
      }}
      party={mockParty.map((c) => ({
        ...c,
        hp: Math.floor(c.hp * 0.4),
      }))}
      combat={mockCombat}
    />
  ),
};

/**
 * Solo player (no party members)
 */
export const SoloPlayer: Story = {
  render: () => (
    <PlayerViewLayout
      character={mockParty[0]}
      party={[mockParty[0]]}
    />
  ),
};
