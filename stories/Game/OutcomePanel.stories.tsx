import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useEffect } from "react";
import {
  OutcomePanel,
  type OutcomePanelMode,
} from "../../apps/web/src/components/game/OutcomePanel";
import type { TestOutcome } from "../../apps/web/src/components/game/OutcomeDisplay";
import type { OutcomeType } from "../../apps/web/src/components/game/OutcomeBadge";

/**
 * OutcomePanel displays recent dice roll outcomes.
 * Filters outcomes based on mode (gm/player/shared) and subscribes to events.
 *
 * For Storybook, we mock the event bus context and manually inject outcomes.
 */
const meta: Meta<typeof OutcomePanel> = {
  title: "Game/OutcomePanel",
  component: OutcomePanel,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    mode: {
      control: "select",
      options: ["gm", "player", "shared"],
    },
    maxOutcomes: {
      control: { type: "number", min: 1, max: 10 },
    },
  },
};

export default meta;
type Story = StoryObj<typeof OutcomePanel>;

// Helper to create test outcomes
const createOutcome = (
  outcome: OutcomeType,
  roll: number,
  difficulty: number,
  opts: Partial<TestOutcome> = {}
): TestOutcome => ({
  outcome,
  roll: {
    expression: "d20",
    rolls: [roll],
    total: roll + (opts.roll?.modifier ?? 0),
    modifier: opts.roll?.modifier,
    ...opts.roll,
  },
  difficulty,
  margin: roll + (opts.roll?.modifier ?? 0) - difficulty,
  ...opts,
});

// Extended outcome type with visibility info
interface MockOutcome extends TestOutcome {
  isPublic?: boolean;
}

// Mock outcomes for display
const mockOutcomes: MockOutcome[] = [
  createOutcome("success", 18, 15, {
    skill: "Stealth",
    characterName: "Elara",
    position: "risky",
    effectLevel: "standard",
    roll: { expression: "d20+5", rolls: [13], total: 18, modifier: 5 },
  }),
  createOutcome("partial", 12, 15, {
    skill: "Persuasion",
    characterName: "Theron",
    position: "risky",
    effectLevel: "standard",
    roll: { expression: "d20+2", rolls: [10], total: 12, modifier: 2 },
  }),
  createOutcome("critical_success", 24, 12, {
    skill: "Perception",
    characterName: "Grimrok",
    position: "controlled",
    effectLevel: "great",
    roll: { expression: "d20+6", rolls: [18], total: 24, modifier: 6 },
  }),
  createOutcome("failure", 7, 15, {
    skill: "Athletics",
    characterName: "Luna",
    position: "desperate",
    effectLevel: "limited",
    roll: { expression: "d20+3", rolls: [4], total: 7, modifier: 3 },
  }),
];

/**
 * Simulated OutcomePanel with mock data
 * (Since OutcomePanel requires EventBusContext, we create a mock version for stories)
 */
const MockOutcomePanel = ({
  mode = "gm",
  playerId,
  maxOutcomes = 5,
  outcomes = mockOutcomes,
}: {
  mode?: OutcomePanelMode;
  playerId?: string;
  maxOutcomes?: number;
  outcomes?: MockOutcome[];
}) => {
  // Filter outcomes based on mode (simulating the real component's behavior)
  let filteredOutcomes: MockOutcome[];
  if (mode === "player" && playerId) {
    // Player mode: filter to only show outcomes for the specified player
    filteredOutcomes = outcomes.filter(o => o.characterName === playerId).slice(0, maxOutcomes);
  } else if (mode === "shared") {
    // Shared mode: filter to only show public outcomes
    filteredOutcomes = outcomes.filter(o => o.isPublic === true).slice(0, maxOutcomes);
  } else {
    // GM mode: show all outcomes
    filteredOutcomes = outcomes.slice(0, maxOutcomes);
  }

  return (
    <div className="w-80 h-96 bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      <div className="flex flex-col h-full">
        {/* Header */}
        <div className="px-3 py-2 border-b border-gray-800">
          <h3 className="text-xs text-gray-500 uppercase">Recent Outcomes</h3>
          <span className="text-[10px] text-gray-600 mt-1">Mode: {mode}</span>
        </div>

        {/* Outcomes list */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
          {filteredOutcomes.length === 0 ? (
            <div className="text-center py-4 text-gray-500 text-sm">
              No rolls yet
            </div>
          ) : (
            filteredOutcomes.map((outcome, index) => (
              <div
                key={index}
                className={`p-2 rounded border ${
                  outcome.outcome === "success" || outcome.outcome === "critical_success"
                    ? "border-green-500/30 bg-green-500/5"
                    : outcome.outcome === "partial"
                    ? "border-amber-500/30 bg-amber-500/5"
                    : "border-red-500/30 bg-red-500/5"
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-gray-400">
                    {outcome.characterName} - {outcome.skill}
                  </span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded ${
                      outcome.outcome === "success"
                        ? "bg-green-500/20 text-green-400"
                        : outcome.outcome === "critical_success"
                        ? "bg-yellow-500/20 text-yellow-400"
                        : outcome.outcome === "partial"
                        ? "bg-amber-500/20 text-amber-400"
                        : outcome.outcome === "failure"
                        ? "bg-red-500/20 text-red-400"
                        : "bg-red-700/20 text-red-500"
                    }`}
                  >
                    {outcome.outcome.replace("_", " ")}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono text-gray-300">
                    {outcome.roll.total}
                  </span>
                  <span className="text-gray-500">vs {outcome.difficulty}</span>
                  <span
                    className={
                      outcome.margin >= 0 ? "text-green-400" : "text-red-400"
                    }
                  >
                    ({outcome.margin >= 0 ? "+" : ""}
                    {outcome.margin})
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Empty state - no rolls yet
 */
export const Empty: Story = {
  render: () => <MockOutcomePanel outcomes={[]} />,
};

/**
 * GM mode - sees all outcomes with GM moves
 */
export const GMMode: Story = {
  render: () => <MockOutcomePanel mode="gm" outcomes={mockOutcomes} />,
};

/**
 * Player mode - sees only own outcomes
 */
export const PlayerMode: Story = {
  render: () => (
    <MockOutcomePanel
      mode="player"
      playerId="Elara"
      outcomes={mockOutcomes}
    />
  ),
};

/**
 * Shared mode - sees public outcomes only
 */
export const SharedMode: Story = {
  render: () => {
    // For shared mode, only show outcomes that are explicitly public
    const publicOutcomes = mockOutcomes.map((o, i) => ({
      ...o,
      // Mark some outcomes as public for demonstration
      isPublic: i % 2 === 0,
    }));
    return <MockOutcomePanel mode="shared" outcomes={publicOutcomes} />;
  },
};

/**
 * With many outcomes (scrollable)
 */
export const ManyOutcomes: Story = {
  render: () => (
    <MockOutcomePanel
      mode="gm"
      maxOutcomes={10}
      outcomes={[
        ...mockOutcomes,
        createOutcome("success", 16, 12, {
          skill: "Investigation",
          characterName: "Elara",
          position: "controlled",
          effectLevel: "standard",
        }),
        createOutcome("critical_failure", 1, 15, {
          skill: "Deception",
          characterName: "Luna",
          position: "desperate",
          effectLevel: "limited",
          roll: { expression: "d20+1", rolls: [1], total: 2, modifier: 1, natural: 1 },
        }),
        createOutcome("partial", 14, 15, {
          skill: "Arcana",
          characterName: "Grimrok",
          position: "risky",
          effectLevel: "great",
        }),
      ]}
    />
  ),
};

/**
 * Live update simulation
 */
export const LiveUpdates: Story = {
  render: () => {
    const LiveUpdatingPanel = () => {
      const [outcomes, setOutcomes] = useState<TestOutcome[]>([mockOutcomes[0]]);

      useEffect(() => {
        const interval = setInterval(() => {
          const newOutcome = mockOutcomes[Math.floor(Math.random() * mockOutcomes.length)];
          setOutcomes((prev) => [
            { ...newOutcome, characterName: `${newOutcome.characterName} (${Date.now() % 1000})` },
            ...prev,
          ].slice(0, 5));
        }, 3000);

        return () => clearInterval(interval);
      }, []);

      return <MockOutcomePanel mode="gm" outcomes={outcomes} />;
    };

    return <LiveUpdatingPanel />;
  },
  parameters: {
    docs: {
      description: {
        story: "Simulates live dice roll updates appearing in the panel.",
      },
    },
  },
};

/**
 * In sidebar context
 */
export const InSidebarContext: Story = {
  render: () => (
    <div className="flex h-[600px] bg-gray-950">
      {/* Simulated left sidebar */}
      <div className="w-72 bg-gray-900 border-r border-gray-800" />

      {/* Main content area */}
      <div className="flex-1 flex items-center justify-center text-gray-600">
        Chat area
      </div>

      {/* Right sidebar with OutcomePanel */}
      <div className="w-80 bg-gray-900 border-l border-gray-800 flex flex-col">
        <MockOutcomePanel mode="gm" outcomes={mockOutcomes} />
      </div>
    </div>
  ),
  parameters: {
    layout: "fullscreen",
  },
};
