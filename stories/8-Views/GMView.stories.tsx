import type { Meta, StoryObj } from "@storybook/react";
import type { CharacterSnapshot, CombatSnapshot, TimeSnapshot } from "@mythxengine/types";
import React, { useState } from "react";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  ClockList,
  OutcomeDisplay,
  PositionEffectSelector,
  GMGuidancePanel,
  type TestOutcome,
} from "@/components/game";
import type { Position, EffectLevel } from "@mythxengine/types";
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
  createCharacter,
  type Clock,
} from "./_decorators";

/**
 * GMView provides the full game master interface with 3-column layout.
 * Shows all characters, combat controls, clocks, chat, outcomes, and GM tools.
 *
 * Note: The actual GMView requires GameStateContext and EventBusContext.
 * This story demonstrates the layout using the underlying components.
 */
const meta: Meta = {
  title: "8 Views/GMView",
  parameters: {
    layout: "fullscreen",
    viewport: {
      defaultViewport: "retro4x3",
    },
  },
};

export default meta;
type Story = StoryObj;

// Helper to create stress for characters
const addStress = (
  characters: CharacterSnapshot[],
  stressLevels: Record<string, number>
): CharacterSnapshot[] => {
  return characters.map((c) => ({
    ...c,
    stress: stressLevels[c.id] !== undefined ? { current: stressLevels[c.id], max: 9 } : undefined,
  }));
};

// Mock outcomes for the right sidebar
const mockOutcomes: TestOutcome[] = [
  {
    outcome: "success",
    roll: { expression: "d20+5", rolls: [13], total: 18, modifier: 5 },
    difficulty: 15,
    margin: 3,
    skill: "Stealth",
    characterName: "Elara",
    position: "risky",
    effectLevel: "standard",
  },
  {
    outcome: "partial",
    roll: { expression: "d20+2", rolls: [10], total: 12, modifier: 2 },
    difficulty: 15,
    margin: -3,
    skill: "Persuasion",
    characterName: "Theron",
    position: "risky",
    effectLevel: "standard",
  },
];

/**
 * Mock GM Tools Panel
 */
const MockGMToolsPanel = ({ latestOutcome }: { latestOutcome?: TestOutcome }) => {
  const [position, setPosition] = useState<Position>("risky");
  const [effect, setEffect] = useState<EffectLevel>("standard");

  const showGuidance =
    latestOutcome &&
    (latestOutcome.outcome === "partial" ||
      latestOutcome.outcome === "failure" ||
      latestOutcome.outcome === "critical_failure");

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-800">
        <h3 className="text-xs text-gray-500 uppercase">GM Tools</h3>
      </div>

      {/* Position/Effect Selector */}
      <div className="px-3 py-3 border-b border-gray-800">
        <h4 className="text-xs text-gray-400 mb-2">Next Roll Framing</h4>
        <PositionEffectSelector
          position={position}
          effect={effect}
          onPositionChange={setPosition}
          onEffectChange={setEffect}
          variant="compact"
        />
      </div>

      {/* Quick Actions */}
      <div className="px-3 py-3 border-b border-gray-800">
        <h4 className="text-xs text-gray-400 mb-2">Quick Actions</h4>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="flex items-center gap-2 px-2 py-1.5 rounded border border-gray-700 text-xs text-purple-400 hover:bg-purple-500/20"
          >
            <span className="font-mono text-[10px]">+S</span>
            <span>Add Stress</span>
          </button>
          <button
            type="button"
            className="flex items-center gap-2 px-2 py-1.5 rounded border border-gray-700 text-xs text-amber-400 hover:bg-amber-500/20"
          >
            <span className="font-mono text-[10px]">C+</span>
            <span>Tick Clock</span>
          </button>
          <button
            type="button"
            className="flex items-center gap-2 px-2 py-1.5 rounded border border-gray-700 text-xs text-blue-400 hover:bg-blue-500/20"
          >
            <span className="font-mono text-[10px]">+C</span>
            <span>Add Condition</span>
          </button>
          <button
            type="button"
            className="flex items-center gap-2 px-2 py-1.5 rounded border border-gray-700 text-xs text-red-400 hover:bg-red-500/20"
          >
            <span className="font-mono text-[10px]">-HP</span>
            <span>Inflict Harm</span>
          </button>
        </div>
      </div>

      {/* GM Guidance */}
      {showGuidance && latestOutcome.position && (
        <div className="px-3 py-3 flex-1 overflow-y-auto">
          <h4 className="text-xs text-gray-400 mb-2">GM Guidance</h4>
          <GMGuidancePanel outcome={latestOutcome.outcome} position={latestOutcome.position} />
        </div>
      )}
    </div>
  );
};

/**
 * Mock Outcome Panel
 */
const MockOutcomePanel = ({ outcomes = mockOutcomes }: { outcomes?: TestOutcome[] }) => (
  <div className="flex flex-col h-full">
    <div className="px-3 py-2 border-b border-gray-800">
      <h3 className="text-xs text-gray-500 uppercase">Recent Outcomes</h3>
    </div>
    <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
      {outcomes.length === 0 ? (
        <div className="text-center py-4 text-gray-500 text-sm">No rolls yet</div>
      ) : (
        outcomes.map((outcome, i) => (
          <OutcomeDisplay key={i} outcome={outcome} variant="compact" showGMMoves={true} />
        ))
      )}
    </div>
  </div>
);

/**
 * Full 3-column GM View layout
 */
const GMViewLayout = ({
  time = mockTime,
  combat = mockCombat,
  party = mockParty,
  npcs = mockNPCs,
  clocks = mockClocks,
  outcomes = mockOutcomes,
  showStress = true,
}: {
  time?: TimeSnapshot;
  combat?: CombatSnapshot;
  party?: CharacterSnapshot[];
  npcs?: CharacterSnapshot[];
  clocks?: Clock[];
  outcomes?: TestOutcome[];
  showStress?: boolean;
}) => {
  // Add stress data if enabled
  const partyWithStress = showStress ? addStress(party, { p1: 3, p2: 5, p3: 7 }) : party;

  return (
    <div className="flex h-full min-h-screen bg-gray-900">
      {/* Left sidebar - Characters & Combat (w-72) */}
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
              Players ({partyWithStress.length})
            </h3>
            <CharacterCardList
              characters={partyWithStress}
              currentTurnId={combat.active ? combat.currentTurnId : null}
              variant="compact"
              showStress={showStress}
            />
          </section>

          {/* NPCs */}
          {npcs.length > 0 && (
            <section>
              <h3 className="text-xs text-gray-500 uppercase mb-2">NPCs ({npcs.length})</h3>
              <CharacterCardList characters={npcs} variant="compact" />
            </section>
          )}
        </div>
      </aside>

      {/* Main content - Chat (flex-1) */}
      <main className="flex-1 flex flex-col p-4">
        <MockChat />
      </main>

      {/* Right sidebar - Outcomes & GM Tools (w-80) */}
      <aside className="w-80 bg-gray-900 border-l border-gray-800 flex flex-col overflow-hidden">
        {/* Outcome Panel (top 40%) */}
        <div className="h-2/5 border-b border-gray-700">
          <MockOutcomePanel outcomes={outcomes} />
        </div>

        {/* GM Tools Panel (bottom 60%) */}
        <div className="flex-1 overflow-y-auto">
          <MockGMToolsPanel latestOutcome={outcomes[0]} />
        </div>
      </aside>
    </div>
  );
};

/**
 * Default GM view with 3-column layout
 */
export const Default: Story = {
  render: () => <GMViewLayout />,
};

/**
 * GM view with active combat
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
      outcomes={[]}
    />
  ),
};

/**
 * GM view with partial/failure outcomes - shows GM guidance
 */
export const WithGuidance: Story = {
  render: () => (
    <GMViewLayout
      outcomes={[
        {
          outcome: "partial",
          roll: { expression: "d20+2", rolls: [10], total: 12, modifier: 2 },
          difficulty: 15,
          margin: -3,
          skill: "Persuasion",
          characterName: "Theron",
          position: "risky",
          effectLevel: "standard",
        },
        {
          outcome: "failure",
          roll: { expression: "d20+1", rolls: [5], total: 6, modifier: 1 },
          difficulty: 15,
          margin: -9,
          skill: "Athletics",
          characterName: "Grimrok",
          position: "desperate",
          effectLevel: "limited",
        },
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
 * GM view with stress tracking
 */
export const WithStress: Story = {
  render: () => (
    <GMViewLayout showStress={true} party={addStress(mockParty, { p1: 2, p2: 6, p3: 8, p4: 4 })} />
  ),
  parameters: {
    docs: {
      description: {
        story:
          "GM view showing stress bars on character cards. Stress is only visible in GM view (private).",
      },
    },
  },
};

/**
 * GM view with critical combat situation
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
      clocks={[createClock("c1", "Escape Window", 6, 5, "countdown")]}
      party={addStress(
        mockParty.map((c) => ({ ...c, hp: Math.floor(c.hp * 0.3) })),
        {
          p1: 6,
          p2: 8,
          p3: 5,
          p4: 7,
        }
      )}
      outcomes={[
        {
          outcome: "critical_failure",
          roll: { expression: "d20+3", rolls: [1], total: 4, modifier: 3, natural: 1 },
          difficulty: 15,
          margin: -11,
          skill: "Attack",
          characterName: "Theron",
          position: "desperate",
          effectLevel: "standard",
        },
      ]}
    />
  ),
};

/**
 * Large party view
 */
export const LargeParty: Story = {
  render: () => (
    <GMViewLayout
      party={[
        ...mockParty,
        createCharacter("p5", "Vex the Cunning", 45, 60, true, ["hidden"]),
        createCharacter("p6", "Brother Marcus", 55, 55, true, []),
      ]}
      npcs={[
        ...mockNPCs,
        createCharacter("n4", "Merchant Guildmaster", 20, 20, false, []),
        createCharacter("n5", "Tavern Regular", 10, 10, false, []),
      ]}
    />
  ),
};
