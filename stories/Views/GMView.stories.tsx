import type { Meta, StoryObj } from "@storybook/react";
import type { CharacterSnapshot, CombatSnapshot, TimeSnapshot } from "@rpg-mcp/types";
import React from "react";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  ClockList,
} from "../../apps/web/src/components/game";
import {
  mockParty,
  mockNPCs,
  mockCombat,
  mockCombatInactive,
  mockTime,
  mockTimeEvening,
  mockClocks,
  MockChat,
  createClock,
  type Clock,
} from "./_decorators";

/**
 * GMView provides the full game master interface.
 * Shows all characters, combat controls, clocks, and full chat.
 *
 * Note: The actual GMView requires GameStateContext. This story
 * demonstrates the layout using the underlying components.
 */
const meta: Meta = {
  title: "Views/GMView",
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj;

/**
 * Simulated GM View layout
 */
const GMViewLayout = ({
  time = mockTime,
  combat = mockCombat,
  party = mockParty,
  npcs = mockNPCs,
  clocks = mockClocks,
}: {
  time?: TimeSnapshot;
  combat?: CombatSnapshot;
  party?: CharacterSnapshot[];
  npcs?: CharacterSnapshot[];
  clocks?: Clock[];
}) => (
  <div className="flex h-screen bg-gray-900">
    {/* Left sidebar - Characters & Combat */}
    <aside className="w-72 bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
        <span className="text-xs text-gray-500 uppercase">GM View</span>
        <div className="w-2 h-2 rounded-full bg-green-500" title="Connected" />
      </div>

      {/* Time display */}
      <div className="px-3 py-2 border-b border-gray-800">
        <TimeTracker time={time} variant="compact" />
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
        {/* Combat tracker */}
        {combat.active && (
          <section>
            <h3 className="text-xs text-gray-500 uppercase mb-2">Combat</h3>
            <CombatStatus combat={combat} variant="compact" />
          </section>
        )}

        {/* Clocks */}
        {clocks.length > 0 && (
          <section>
            <h3 className="text-xs text-gray-500 uppercase mb-2">Clocks</h3>
            <ClockList clocks={clocks} variant="compact" />
          </section>
        )}

        {/* Player Characters */}
        <section>
          <h3 className="text-xs text-gray-500 uppercase mb-2">
            Players ({party.length})
          </h3>
          <CharacterCardList
            characters={party}
            currentTurnId={combat.active ? combat.currentTurnId : null}
            variant="compact"
          />
        </section>

        {/* NPCs */}
        {npcs.length > 0 && (
          <section>
            <h3 className="text-xs text-gray-500 uppercase mb-2">
              NPCs ({npcs.length})
            </h3>
            <CharacterCardList characters={npcs} variant="compact" />
          </section>
        )}
      </div>
    </aside>

    {/* Main content - Chat */}
    <main className="flex-1 flex flex-col p-4">
      <MockChat />
    </main>
  </div>
);

/**
 * Default GM view with active combat
 */
export const Default: Story = {
  render: () => <GMViewLayout />,
};

/**
 * GM view with combat active
 */
export const WithCombat: Story = {
  render: () => (
    <GMViewLayout
      combat={mockCombat}
      clocks={[
        createClock("c1", "Reinforcements", 6, 4, "countdown"),
        createClock("c2", "Escape Route", 4, 2, "progress"),
      ]}
    />
  ),
};

/**
 * GM view without combat (exploration)
 */
export const Exploration: Story = {
  render: () => (
    <GMViewLayout
      combat={mockCombatInactive}
      time={mockTimeEvening}
      clocks={[
        createClock("c1", "Night Watch", 8, 3, "countdown"),
        createClock("c2", "Gather Supplies", 6, 5, "progress"),
      ]}
    />
  ),
};

/**
 * GM view with many clocks
 */
export const ManyClocks: Story = {
  render: () => (
    <GMViewLayout
      combat={mockCombatInactive}
      clocks={[
        createClock("c1", "Ritual of Binding", 8, 6, "countdown"),
        createClock("c2", "Guards Alert", 4, 2, "countdown"),
        createClock("c3", "Storm Approaching", 6, 4, "countdown"),
        createClock("c4", "Gather Evidence", 6, 3, "progress"),
        createClock("c5", "Build Alliance", 8, 5, "progress"),
        createClock("c6", "Repair Ship", 4, 4, "progress"),
      ]}
    />
  ),
};

/**
 * GM view with many characters
 */
export const LargeParty: Story = {
  render: () => (
    <GMViewLayout
      party={[
        ...mockParty,
        { id: "p5", name: "Vex the Cunning", hp: 45, maxHp: 60, conditions: ["hidden"], isPlayer: true },
        { id: "p6", name: "Brother Marcus", hp: 55, maxHp: 55, conditions: [], isPlayer: true },
      ]}
      npcs={[
        ...mockNPCs,
        { id: "n4", name: "Merchant Guildmaster", hp: 20, maxHp: 20, conditions: [], isPlayer: false },
        { id: "n5", name: "Tavern Regular", hp: 10, maxHp: 10, conditions: [], isPlayer: false },
      ]}
    />
  ),
};

/**
 * GM view with combat at critical moment
 */
export const CriticalCombat: Story = {
  render: () => (
    <GMViewLayout
      combat={{
        ...mockCombat,
        round: 8,
        combatants: mockCombat.combatants.map((c) =>
          c.isEnemy ? c : { ...c, hp: Math.floor(c.hp * 0.3) }
        ),
      }}
      clocks={[
        createClock("c1", "Escape Window", 6, 5, "countdown"),
      ]}
    />
  ),
};
