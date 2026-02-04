import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  ClockList,
} from "@/components/game";
import {
  mockParty,
  mockNPCs,
  mockCombat,
  mockCombatInactive,
  mockTime,
  mockTimeEvening,
  mockTimeNight,
  mockClocks,
  MockChat,
  createClock,
} from "./_decorators";

/**
 * SharedView is a read-only spectator/display view for shared screens.
 * Optimized for TV/projector display with no interactive controls.
 *
 * Note: The actual SharedView requires GameStateContext. This story
 * demonstrates the layout using the underlying components.
 */
const meta: Meta = {
  title: "8 Views/SharedView",
  parameters: {
    layout: "fullscreen",
    viewport: {
      defaultViewport: "retro4x3",
    },
  },
};

export default meta;
type Story = StoryObj;

/**
 * Simulated Shared View layout
 */
const SharedViewLayout = ({
  time = mockTime,
  combat = mockCombatInactive,
  party = mockParty,
  npcs = mockNPCs,
  clocks = mockClocks,
  isConnected = true,
  showNarrative = true,
}: {
  time?: typeof mockTime;
  combat?: typeof mockCombat | typeof mockCombatInactive;
  party?: typeof mockParty;
  npcs?: typeof mockNPCs;
  clocks?: typeof mockClocks;
  isConnected?: boolean;
  showNarrative?: boolean;
}) => (
  <div className="flex h-full min-h-screen bg-gray-950">
    {/* Left panel - Game state */}
    <aside className="w-80 bg-gray-900/50 border-r border-gray-800 flex flex-col overflow-hidden">
      {/* Header with time */}
      <div className="p-4 border-b border-gray-800">
        <TimeTracker time={time} variant="detailed" />
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Combat status */}
        {combat.active && (
          <section>
            <h3 className="text-sm font-medium text-gray-400 mb-3">Combat</h3>
            <CombatStatus combat={combat} variant="default" />
          </section>
        )}

        {/* Active characters */}
        <section>
          <h3 className="text-sm font-medium text-gray-400 mb-3">Heroes</h3>
          <CharacterCardList
            characters={party}
            currentTurnId={combat.active ? combat.currentTurnId : null}
            variant="default"
          />
        </section>

        {/* NPCs (if any visible) */}
        {npcs.length > 0 && (
          <section>
            <h3 className="text-sm font-medium text-gray-400 mb-3">
              Other Characters
            </h3>
            <CharacterCardList
              characters={npcs}
              currentTurnId={combat.active ? combat.currentTurnId : null}
              variant="compact"
            />
          </section>
        )}

        {/* Clocks */}
        {clocks.length > 0 && (
          <section>
            <h3 className="text-sm font-medium text-gray-400 mb-3">Clocks</h3>
            <ClockList clocks={clocks} variant="compact" />
          </section>
        )}
      </div>

      {/* Connection status footer */}
      <div className="p-3 border-t border-gray-800 flex items-center justify-between">
        <span className="text-xs text-gray-600">Shared Display</span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-600">
            {isConnected ? "Live" : "Disconnected"}
          </span>
          <div
            className={`w-2 h-2 rounded-full ${
              isConnected ? "bg-green-500 animate-pulse" : "bg-red-500"
            }`}
          />
        </div>
      </div>
    </aside>

    {/* Main panel - Narrative display */}
    <main className="flex-1 flex flex-col overflow-hidden p-4">
      {showNarrative ? (
        <MockChat readonly />
      ) : (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center text-gray-600">
            <div className="text-6xl mb-4">⚔️</div>
            <div className="text-xl">Adventure Awaits</div>
            <div className="text-sm mt-2">
              Waiting for the story to begin...
            </div>
          </div>
        </div>
      )}
    </main>
  </div>
);

/**
 * Default shared view (exploration mode)
 */
export const Default: Story = {
  render: () => <SharedViewLayout />,
};

/**
 * Shared view during active combat
 */
export const WithCombat: Story = {
  render: () => (
    <SharedViewLayout
      combat={mockCombat}
      clocks={[
        createClock("c1", "Reinforcements", 6, 4, "countdown"),
        createClock("c2", "Escape Route", 4, 2, "progress"),
      ]}
    />
  ),
};

/**
 * Shared view in evening
 */
export const Evening: Story = {
  render: () => (
    <SharedViewLayout
      time={mockTimeEvening}
      combat={mockCombatInactive}
      clocks={[
        createClock("c1", "Night Watch", 8, 3, "countdown"),
      ]}
    />
  ),
};

/**
 * Shared view at night
 */
export const NightTime: Story = {
  render: () => (
    <SharedViewLayout
      time={mockTimeNight}
      combat={mockCombatInactive}
      clocks={[
        createClock("c1", "Dawn Approaches", 6, 5, "countdown"),
      ]}
    />
  ),
};

/**
 * Shared view with many clocks
 */
export const ManyClocks: Story = {
  render: () => (
    <SharedViewLayout
      clocks={[
        createClock("c1", "Ritual of Binding", 8, 6, "countdown"),
        createClock("c2", "Guards Alert", 4, 2, "countdown"),
        createClock("c3", "Storm Approaching", 6, 4, "countdown"),
        createClock("c4", "Gather Evidence", 6, 3, "progress"),
        createClock("c5", "Build Alliance", 8, 5, "progress"),
      ]}
    />
  ),
};

/**
 * Shared view waiting for story (no narrative)
 */
export const WaitingForStory: Story = {
  render: () => (
    <SharedViewLayout
      showNarrative={false}
      party={mockParty}
      clocks={[]}
    />
  ),
};

/**
 * Shared view disconnected
 */
export const Disconnected: Story = {
  render: () => (
    <SharedViewLayout
      isConnected={false}
    />
  ),
};

/**
 * Shared view with large party
 */
export const LargeParty: Story = {
  render: () => (
    <SharedViewLayout
      party={[
        ...mockParty,
        { id: "p5", name: "Vex the Cunning", hp: 45, maxHp: 60, conditions: ["hidden"], isPlayer: true },
        { id: "p6", name: "Brother Marcus", hp: 55, maxHp: 55, conditions: [], isPlayer: true },
      ]}
      npcs={[
        ...mockNPCs,
        { id: "n4", name: "Merchant Guildmaster", hp: 20, maxHp: 20, conditions: [], isPlayer: false },
      ]}
    />
  ),
};

/**
 * Shared view with critical combat situation
 */
export const CriticalSituation: Story = {
  render: () => (
    <SharedViewLayout
      combat={{
        ...mockCombat,
        round: 8,
        combatants: mockCombat.combatants.map((c) =>
          c.isEnemy ? c : { ...c, hp: Math.floor(c.hp * 0.25) }
        ),
      }}
      party={mockParty.map((c) => ({
        ...c,
        hp: Math.floor(c.hp * 0.25),
        conditions: [...c.conditions, "exhausted"],
      }))}
      clocks={[
        createClock("c1", "Temple Collapse", 6, 5, "countdown"),
      ]}
    />
  ),
};
