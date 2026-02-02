import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  OutcomeDisplay,
  OutcomeDisplayInline,
  type TestOutcome,
} from "../../apps/web/src/components/game/OutcomeDisplay";
import type { OutcomeType, Position, EffectLevel } from "../../apps/web/src/components/game/OutcomeBadge";

/**
 * OutcomeDisplay shows complete test results including roll, margin, position/effect, and GM moves.
 * This is the full outcome card used after test resolution.
 */
const meta: Meta<typeof OutcomeDisplay> = {
  title: "Game/OutcomeDisplay",
  component: OutcomeDisplay,
  subcomponents: { OutcomeDisplayInline },
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "compact", "expanded"],
    },
    showGMMoves: {
      control: "boolean",
    },
    showPositionEffect: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof OutcomeDisplay>;

// Helper to create test outcomes
const createOutcome = (
  outcome: OutcomeType,
  roll: number,
  difficulty: number,
  opts: Partial<TestOutcome> = {}
): TestOutcome => {
  // Merge values to ensure margin is consistent with final roll/difficulty
  const mergedTotal = opts.roll?.total ?? roll;
  const mergedDifficulty = opts.difficulty ?? difficulty;
  const mergedModifier = opts.roll?.modifier ?? 0;

  // Spread opts first, then override with computed values to ensure consistency
  return {
    ...opts,
    outcome,
    roll: {
      expression: "d20",
      rolls: [mergedTotal - mergedModifier],
      total: mergedTotal,
      modifier: mergedModifier || undefined,
      ...opts.roll,
    },
    difficulty: mergedDifficulty,
    margin: mergedTotal - mergedDifficulty,
  };
};

/**
 * Default outcome display
 */
export const Default: Story = {
  args: {
    outcome: createOutcome("success", 18, 15, {
      skill: "Stealth",
      characterName: "Elara",
      position: "risky",
      effectLevel: "standard",
    }),
    showGMMoves: false,
    showPositionEffect: true,
    variant: "default",
  },
};

/**
 * All five outcome types
 */
export const AllOutcomes: Story = {
  render: () => {
    const outcomes: Array<{
      outcome: OutcomeType;
      roll: number;
      difficulty: number;
      label: string;
    }> = [
      { outcome: "critical_success", roll: 25, difficulty: 15, label: "Critical Success (margin ≥10 or nat 20)" },
      { outcome: "success", roll: 17, difficulty: 15, label: "Success (margin ≥0)" },
      { outcome: "partial", roll: 14, difficulty: 15, label: "Partial (margin -4 to -1)" },
      { outcome: "failure", roll: 8, difficulty: 15, label: "Failure (margin <-4)" },
      { outcome: "critical_failure", roll: 1, difficulty: 15, label: "Critical Failure (nat 1)" },
    ];

    return (
      <div className="space-y-4 max-w-md">
        <h3 className="text-sm text-gray-400 mb-2">Five-Tier Outcome System</h3>
        {outcomes.map(({ outcome, roll, difficulty, label }) => (
          <div key={outcome}>
            <div className="text-xs text-gray-500 mb-1">{label}</div>
            <OutcomeDisplay
              outcome={createOutcome(outcome, roll, difficulty)}
              variant="compact"
            />
          </div>
        ))}
      </div>
    );
  },
};

/**
 * Display variants
 */
export const Variants: Story = {
  render: () => {
    const testOutcome = createOutcome("partial", 14, 15, {
      skill: "Persuasion",
      characterName: "Theron",
      position: "risky",
      effectLevel: "standard",
    });

    return (
      <div className="space-y-6 max-w-md">
        <div>
          <div className="text-xs text-gray-400 mb-2">Compact</div>
          <OutcomeDisplay outcome={testOutcome} variant="compact" />
        </div>

        <div>
          <div className="text-xs text-gray-400 mb-2">Default</div>
          <OutcomeDisplay outcome={testOutcome} variant="default" />
        </div>

        <div>
          <div className="text-xs text-gray-400 mb-2">Expanded</div>
          <OutcomeDisplay outcome={testOutcome} variant="expanded" />
        </div>
      </div>
    );
  },
};

/**
 * With GM moves (GM view)
 */
export const WithGMMoves: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <h3 className="text-sm text-gray-400">GM View (with suggested moves)</h3>

      <OutcomeDisplay
        outcome={createOutcome("partial", 12, 15, {
          skill: "Stealth",
          characterName: "Elara",
          position: "risky",
          effectLevel: "standard",
        })}
        showGMMoves
      />

      <OutcomeDisplay
        outcome={createOutcome("failure", 6, 15, {
          skill: "Athletics",
          characterName: "Theron",
          position: "desperate",
          effectLevel: "standard",
        })}
        showGMMoves
      />
    </div>
  ),
};

/**
 * Critical success outcome
 */
export const CriticalSuccess: Story = {
  args: {
    outcome: createOutcome("critical_success", 25, 15, {
      skill: "Arcana",
      characterName: "Grimrok",
      position: "risky",
      effectLevel: "great",
      roll: {
        expression: "d20+8",
        rolls: [17],
        total: 25,
        modifier: 8,
      },
    }),
    variant: "default",
    showGMMoves: true,
  },
};

/**
 * Critical failure outcome
 */
export const CriticalFailure: Story = {
  args: {
    outcome: createOutcome("critical_failure", 4, 15, {
      skill: "Deception",
      characterName: "Luna",
      position: "desperate",
      effectLevel: "limited",
      roll: {
        expression: "d20+3",
        rolls: [1],
        total: 4,
        modifier: 3,
        natural: 1,
      },
    }),
    variant: "expanded",
    showGMMoves: true,
  },
};

/**
 * With context description
 */
export const WithContext: Story = {
  args: {
    outcome: createOutcome("partial", 13, 15, {
      skill: "Stealth",
      characterName: "Elara",
      position: "risky",
      effectLevel: "standard",
      context: "You slip past the first guard, but the second one catches movement from the corner of their eye.",
    }),
    showGMMoves: true,
    variant: "default",
  },
};

/**
 * Position/effect combinations
 */
export const PositionEffectCombinations: Story = {
  render: () => {
    const combinations: Array<{
      position: Position;
      effect: EffectLevel;
      outcome: OutcomeType;
      roll: number;
    }> = [
      { position: "controlled", effect: "standard", outcome: "success", roll: 16 },
      { position: "risky", effect: "standard", outcome: "partial", roll: 12 },
      { position: "desperate", effect: "great", outcome: "failure", roll: 8 },
    ];

    return (
      <div className="space-y-4 max-w-md">
        <h3 className="text-sm text-gray-400">Position × Effect Examples</h3>
        {combinations.map(({ position, effect, outcome, roll }, i) => (
          <OutcomeDisplay
            key={i}
            outcome={createOutcome(outcome, roll, 15, {
              position,
              effectLevel: effect,
              skill: "Test",
            })}
            showGMMoves
          />
        ))}
      </div>
    );
  },
};

/**
 * Hide position/effect
 */
export const WithoutPositionEffect: Story = {
  args: {
    outcome: createOutcome("success", 18, 15, {
      skill: "Perception",
      characterName: "Elara",
    }),
    showPositionEffect: false,
    variant: "default",
  },
};

// ============ Inline Display Stories ============

/**
 * Inline outcome display
 */
export const Inline: Story = {
  render: () => (
    <div className="space-y-4">
      <p className="text-sm text-gray-300">
        Elara attempts a Stealth check:{" "}
        <OutcomeDisplayInline
          outcome="success"
          roll={18}
          difficulty={15}
          skill="Stealth"
        />
      </p>
      <p className="text-sm text-gray-300">
        The fireball save:{" "}
        <OutcomeDisplayInline
          outcome="failure"
          roll={8}
          difficulty={15}
        />
      </p>
      <p className="text-sm text-gray-300">
        Critical hit!{" "}
        <OutcomeDisplayInline
          outcome="critical_success"
          roll={20}
          difficulty={12}
          skill="Attack"
        />
      </p>
    </div>
  ),
};

/**
 * Roll history with outcomes
 */
export const RollHistory: Story = {
  render: () => {
    const history: TestOutcome[] = [
      createOutcome("success", 18, 15, { skill: "Stealth", characterName: "Elara" }),
      createOutcome("partial", 13, 15, { skill: "Persuasion", characterName: "Theron" }),
      createOutcome("critical_success", 24, 12, { skill: "Perception", characterName: "Grimrok" }),
      createOutcome("failure", 7, 15, { skill: "Athletics", characterName: "Luna" }),
    ];

    return (
      <div className="p-4 bg-gray-800 rounded-lg max-w-md">
        <h3 className="text-sm font-medium text-gray-200 mb-3">
          Recent Rolls
        </h3>
        <div className="space-y-2">
          {history.map((outcome, i) => (
            <OutcomeDisplay
              key={i}
              outcome={outcome}
              variant="compact"
            />
          ))}
        </div>
      </div>
    );
  },
};

/**
 * GM resolution panel
 */
export const GMResolutionPanel: Story = {
  render: () => (
    <div className="p-4 bg-gray-900 rounded-lg max-w-lg">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-medium text-gray-200">
          Stealth Check Resolution
        </h3>
        <span className="text-xs text-gray-500">
          Elara vs Guard Perception
        </span>
      </div>

      <OutcomeDisplay
        outcome={createOutcome("partial", 14, 15, {
          skill: "Stealth",
          characterName: "Elara the Swift",
          position: "risky",
          effectLevel: "standard",
          context: "The guard's attention is drawn to a noise, but they haven't spotted you yet. You have one action before they investigate.",
          roll: {
            expression: "d20+7",
            rolls: [7],
            total: 14,
            modifier: 7,
          },
        })}
        variant="expanded"
        showGMMoves
      />

      <div className="mt-4 pt-4 border-t border-gray-700">
        <button type="button" className="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">
          Continue Play
        </button>
      </div>
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Complete GM resolution panel with outcome, context, and suggested moves.",
      },
    },
  },
};

/**
 * Player view (no GM moves)
 */
export const PlayerView: Story = {
  render: () => (
    <div className="p-4 bg-gray-800 rounded-lg max-w-md">
      <h3 className="text-sm font-medium text-gray-200 mb-3">
        Your Roll
      </h3>
      <OutcomeDisplay
        outcome={createOutcome("partial", 14, 15, {
          skill: "Stealth",
          position: "risky",
          effectLevel: "standard",
        })}
        showGMMoves={false}
        variant="default"
      />
      <div className="mt-3 text-xs text-gray-500">
        Waiting for GM to describe the outcome...
      </div>
    </div>
  ),
};

/**
 * Attack roll outcome
 */
export const AttackRollOutcome: Story = {
  render: () => (
    <div className="space-y-4 max-w-md">
      <OutcomeDisplay
        outcome={{
          outcome: "success",
          roll: {
            expression: "d20+6",
            rolls: [15],
            total: 21,
            modifier: 6,
          },
          difficulty: 15,
          margin: 6,
          skill: "Attack",
          characterName: "Theron",
          position: "risky",
          effectLevel: "standard",
          context: "Your sword strike finds its mark! Roll damage.",
        }}
        variant="default"
      />

      <div className="p-3 bg-gray-800 rounded">
        <div className="text-xs text-gray-400 mb-2">Damage Roll</div>
        <div className="text-lg font-mono text-red-400">
          2d6+4 = 12 slashing damage
        </div>
      </div>
    </div>
  ),
};
