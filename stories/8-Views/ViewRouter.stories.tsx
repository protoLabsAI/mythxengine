import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  ClockList,
  CharacterCard,
  CombatStatusCompact,
  TimeTrackerInline,
} from "@/components/game";
import {
  mockParty,
  mockNPCs,
  mockCombat,
  mockTime,
  mockClocks,
  MockChat,
} from "./_decorators";
import { CharacterDetailPanel } from "./_components";

/**
 * ViewRouter routes to the appropriate view based on user role.
 * Supports GM, Player, and Shared (spectator) views.
 *
 * Note: The actual ViewRouter requires context providers.
 * This story demonstrates the routing concept with simulated layouts.
 */
const meta: Meta = {
  title: "8 Views/ViewRouter",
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
 * Role badge indicator
 */
const RoleBadge = ({ role }: { role: "gm" | "player" | "shared" }) => {
  const colors = {
    gm: "bg-purple-500/20 text-purple-400 border-purple-500/50",
    player: "bg-blue-500/20 text-blue-400 border-blue-500/50",
    shared: "bg-gray-500/20 text-gray-400 border-gray-500/50",
  };

  const labels = {
    gm: "GM View",
    player: "Player View",
    shared: "Shared View",
  };

  return (
    <div
      className={`fixed top-4 right-4 z-50 px-3 py-1 rounded-full border text-xs font-medium ${colors[role]}`}
    >
      {labels[role]}
    </div>
  );
};

/**
 * Simulated GM View
 */
const GMViewSimulated = () => (
  <div className="flex h-full min-h-screen bg-gray-900">
    <RoleBadge role="gm" />
    <aside className="w-72 bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
        <span className="text-xs text-gray-500 uppercase">GM View</span>
        <div className="w-2 h-2 rounded-full bg-green-500" title="Connected" />
      </div>
      <div className="px-3 py-2 border-b border-gray-800">
        <TimeTracker time={mockTime} variant="compact" />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
        <section>
          <h3 className="text-xs text-gray-500 uppercase mb-2">Combat</h3>
          <CombatStatus combat={mockCombat} variant="compact" />
        </section>
        <section>
          <h3 className="text-xs text-gray-500 uppercase mb-2">Clocks</h3>
          <ClockList clocks={mockClocks} variant="compact" />
        </section>
        <section>
          <h3 className="text-xs text-gray-500 uppercase mb-2">
            Players ({mockParty.length})
          </h3>
          <CharacterCardList
            characters={mockParty}
            currentTurnId={mockCombat.currentTurnId}
            variant="compact"
          />
        </section>
        <section>
          <h3 className="text-xs text-gray-500 uppercase mb-2">
            NPCs ({mockNPCs.length})
          </h3>
          <CharacterCardList characters={mockNPCs} variant="compact" />
        </section>
      </div>
    </aside>
    <main className="flex-1 flex flex-col p-4">
      <MockChat />
    </main>
  </div>
);

/**
 * Simulated Player View
 */
const PlayerViewSimulated = ({ characterId = "p1" }: { characterId?: string }) => {
  const character = mockParty.find((c) => c.id === characterId) || mockParty[0];
  const isMyTurn = mockCombat.active && mockCombat.currentTurnId === character.id;
  const others = mockParty.filter((c) => c.id !== character.id);

  return (
    <div className="flex h-full min-h-screen bg-gray-900">
      <RoleBadge role="player" />
      <aside className="w-80 bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
          <span className="text-xs text-gray-500 uppercase">Player View</span>
          <TimeTrackerInline time={mockTime} />
        </div>
        {mockCombat.active && (
          <div className="px-3 py-2 border-b border-gray-800">
            <CombatStatusCompact combat={mockCombat} />
          </div>
        )}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <CharacterDetailPanel character={character} isMyTurn={isMyTurn} />
          {others.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs text-gray-500 uppercase">Party</h3>
              {others.map((char) => (
                <CharacterCard
                  key={char.id}
                  character={char}
                  isCurrentTurn={char.id === mockCombat.currentTurnId}
                  variant="mini"
                />
              ))}
            </div>
          )}
        </div>
      </aside>
      <main className="flex-1 flex flex-col p-4">
        <MockChat />
      </main>
    </div>
  );
};

/**
 * Simulated Shared View
 */
const SharedViewSimulated = () => (
  <div className="flex h-full min-h-screen bg-gray-950">
    <RoleBadge role="shared" />
    <aside className="w-80 bg-gray-900/50 border-r border-gray-800 flex flex-col overflow-hidden">
      <div className="p-4 border-b border-gray-800">
        <TimeTracker time={mockTime} variant="detailed" />
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        <section>
          <h3 className="text-sm font-medium text-gray-400 mb-3">Heroes</h3>
          <CharacterCardList
            characters={mockParty}
            currentTurnId={mockCombat.currentTurnId}
            variant="default"
          />
        </section>
        {mockNPCs.length > 0 && (
          <section>
            <h3 className="text-sm font-medium text-gray-400 mb-3">
              Other Characters
            </h3>
            <CharacterCardList
              characters={mockNPCs}
              variant="compact"
            />
          </section>
        )}
        <section>
          <h3 className="text-sm font-medium text-gray-400 mb-3">Clocks</h3>
          <ClockList clocks={mockClocks} variant="compact" />
        </section>
      </div>
      <div className="p-3 border-t border-gray-800 flex items-center justify-between">
        <span className="text-xs text-gray-600">Shared Display</span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-600">Live</span>
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
        </div>
      </div>
    </aside>
    <main className="flex-1 flex flex-col overflow-hidden p-4">
      <MockChat readonly />
    </main>
  </div>
);

/**
 * GM View - Full control interface
 */
export const GMMode: Story = {
  render: () => <GMViewSimulated />,
};

/**
 * Player View - Character-focused interface
 */
export const PlayerMode: Story = {
  render: () => <PlayerViewSimulated />,
};

/**
 * Player View - It's your turn
 */
export const PlayerModeYourTurn: Story = {
  render: () => <PlayerViewSimulated characterId="p2" />,
};

/**
 * Shared View - Spectator/display interface
 */
export const SharedMode: Story = {
  render: () => <SharedViewSimulated />,
};

/**
 * Role comparison - All three views side by side
 */
export const RoleComparison: Story = {
  render: () => (
    <div className="grid grid-cols-3 h-full min-h-screen bg-gray-950">
      <div className="border-r border-gray-700 relative overflow-hidden">
        <div className="absolute top-2 left-2 z-10 px-2 py-1 bg-purple-500/20 text-purple-400 text-xs rounded">
          GM
        </div>
        <div className="h-full overflow-auto">
          <div className="p-2 space-y-2">
            <TimeTracker time={mockTime} variant="compact" />
            <CombatStatus combat={mockCombat} variant="compact" />
            <ClockList clocks={mockClocks} variant="compact" />
            <CharacterCardList
              characters={[...mockParty, ...mockNPCs]}
              currentTurnId={mockCombat.currentTurnId}
              variant="compact"
            />
          </div>
        </div>
      </div>

      <div className="border-r border-gray-700 relative overflow-hidden">
        <div className="absolute top-2 left-2 z-10 px-2 py-1 bg-blue-500/20 text-blue-400 text-xs rounded">
          Player
        </div>
        <div className="h-full overflow-auto p-2 space-y-2">
          <CharacterDetailPanel
            character={mockParty[1]}
            isMyTurn={true}
          />
          <div className="space-y-1">
            {mockParty.filter((c) => c.id !== "p2").map((char) => (
              <CharacterCard
                key={char.id}
                character={char}
                variant="mini"
              />
            ))}
          </div>
        </div>
      </div>

      <div className="relative overflow-hidden">
        <div className="absolute top-2 left-2 z-10 px-2 py-1 bg-gray-500/20 text-gray-400 text-xs rounded">
          Shared
        </div>
        <div className="h-full overflow-auto p-2 space-y-2">
          <TimeTracker time={mockTime} variant="detailed" />
          <CharacterCardList
            characters={mockParty}
            currentTurnId={mockCombat.currentTurnId}
            variant="default"
          />
          <ClockList clocks={mockClocks} variant="compact" />
        </div>
      </div>
    </div>
  ),
};
