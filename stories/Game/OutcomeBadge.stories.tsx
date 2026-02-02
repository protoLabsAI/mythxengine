import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  OutcomeBadge,
  PositionBadge,
  EffectBadge,
  PositionEffectBadge,
  type OutcomeType,
  type Position,
  type EffectLevel,
} from "../../apps/web/src/components/game/OutcomeBadge";

/**
 * OutcomeBadge displays the five-tier outcome system from FitD-inspired mechanics.
 * Each outcome has distinct colors, icons, and animations.
 */
const meta: Meta<typeof OutcomeBadge> = {
  title: "Game/OutcomeBadge",
  component: OutcomeBadge,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    outcome: {
      control: "select",
      options: ["critical_success", "success", "partial", "failure", "critical_failure"],
    },
    variant: {
      control: "select",
      options: ["large", "default", "compact", "mini"],
    },
    showIcon: {
      control: "boolean",
    },
    animate: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof OutcomeBadge>;

/**
 * Default outcome badge with controls
 */
export const Default: Story = {
  args: {
    outcome: "success",
    variant: "default",
    showIcon: true,
    animate: true,
  },
};

/**
 * All five outcome types
 */
export const AllOutcomes: Story = {
  render: () => {
    const outcomes: OutcomeType[] = [
      "critical_success",
      "success",
      "partial",
      "failure",
      "critical_failure",
    ];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400 mb-2">Five-Tier Outcome System</h3>
        <div className="flex flex-wrap gap-2">
          {outcomes.map((outcome) => (
            <OutcomeBadge key={outcome} outcome={outcome} />
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Badge size variants
 */
export const Variants: Story = {
  render: () => (
    <div className="space-y-4">
      <div>
        <div className="text-xs text-gray-400 mb-2">Large</div>
        <OutcomeBadge outcome="critical_success" variant="large" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Default</div>
        <OutcomeBadge outcome="success" variant="default" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Compact</div>
        <OutcomeBadge outcome="partial" variant="compact" />
      </div>
      <div>
        <div className="text-xs text-gray-400 mb-2">Mini</div>
        <OutcomeBadge outcome="failure" variant="mini" />
      </div>
    </div>
  ),
};

/**
 * Badges without icons
 */
export const WithoutIcons: Story = {
  render: () => {
    const outcomes: OutcomeType[] = [
      "critical_success",
      "success",
      "partial",
      "failure",
      "critical_failure",
    ];

    return (
      <div className="flex flex-wrap gap-2">
        {outcomes.map((outcome) => (
          <OutcomeBadge key={outcome} outcome={outcome} showIcon={false} />
        ))}
      </div>
    );
  },
};

/**
 * Static badges (no animation)
 */
export const NoAnimation: Story = {
  render: () => {
    const outcomes: OutcomeType[] = [
      "critical_success",
      "success",
      "partial",
      "failure",
      "critical_failure",
    ];

    return (
      <div className="flex flex-wrap gap-2">
        {outcomes.map((outcome) => (
          <OutcomeBadge key={outcome} outcome={outcome} animate={false} />
        ))}
      </div>
    );
  },
};

/**
 * Critical success with bounce animation
 */
export const CriticalSuccessAnimated: Story = {
  args: {
    outcome: "critical_success",
    variant: "large",
    animate: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Critical success triggers a bounce animation on mount.",
      },
    },
  },
};

/**
 * Partial success with pulse animation
 */
export const PartialAnimated: Story = {
  args: {
    outcome: "partial",
    variant: "large",
    animate: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Partial success has a continuous pulse animation to indicate uncertainty.",
      },
    },
  },
};

/**
 * Critical failure with shake animation
 */
export const CriticalFailureAnimated: Story = {
  args: {
    outcome: "critical_failure",
    variant: "large",
    animate: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Critical failure triggers a shake animation to emphasize disaster.",
      },
    },
  },
};

// ============ Position Badge Stories ============

/**
 * Position badges (FitD risk levels)
 */
export const PositionBadges: Story = {
  render: () => {
    const positions: Position[] = ["controlled", "risky", "desperate"];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400 mb-2">Position (Risk Level)</h3>
        <div className="flex gap-2">
          {positions.map((position) => (
            <PositionBadge key={position} position={position} />
          ))}
        </div>
        <div className="text-xs text-gray-400 mt-4 mb-2">Compact</div>
        <div className="flex gap-2">
          {positions.map((position) => (
            <PositionBadge key={position} position={position} variant="compact" />
          ))}
        </div>
      </div>
    );
  },
};

// ============ Effect Badge Stories ============

/**
 * Effect badges (FitD impact levels)
 */
export const EffectBadges: Story = {
  render: () => {
    const effects: EffectLevel[] = ["limited", "standard", "great"];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400 mb-2">Effect (Impact Level)</h3>
        <div className="flex gap-2">
          {effects.map((effect) => (
            <EffectBadge key={effect} effect={effect} />
          ))}
        </div>
        <div className="text-xs text-gray-400 mt-4 mb-2">Compact</div>
        <div className="flex gap-2">
          {effects.map((effect) => (
            <EffectBadge key={effect} effect={effect} variant="compact" />
          ))}
        </div>
      </div>
    );
  },
};

// ============ Combined Position/Effect Stories ============

/**
 * Combined position and effect display
 */
export const PositionEffectCombined: Story = {
  render: () => {
    const combinations: Array<{ position: Position; effect: EffectLevel }> = [
      { position: "controlled", effect: "standard" },
      { position: "risky", effect: "standard" },
      { position: "desperate", effect: "great" },
      { position: "risky", effect: "limited" },
    ];

    return (
      <div className="space-y-3">
        <h3 className="text-sm text-gray-400 mb-2">Position / Effect Combinations</h3>
        {combinations.map((combo, i) => (
          <div key={i} className="flex items-center gap-2">
            <PositionEffectBadge position={combo.position} effect={combo.effect} />
          </div>
        ))}
      </div>
    );
  },
};

// ============ Roll Result Context Stories ============

/**
 * Outcome in roll result context
 */
export const RollResultContext: Story = {
  render: () => (
    <div className="space-y-4 p-4 bg-gray-800 rounded-lg">
      <h3 className="text-sm text-gray-300">Stealth Check</h3>
      <div className="flex items-center gap-4">
        <div className="text-2xl font-mono text-gray-200">15</div>
        <div className="text-gray-500">vs DC 12</div>
        <OutcomeBadge outcome="success" />
      </div>
    </div>
  ),
};

/**
 * Outcome with position/effect context
 */
export const FullRollDisplay: Story = {
  render: () => (
    <div className="space-y-4 p-4 bg-gray-800 rounded-lg max-w-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm text-gray-300">Attack Roll</h3>
        <PositionEffectBadge position="risky" effect="standard" variant="compact" />
      </div>

      <div className="flex items-center gap-4 p-3 bg-gray-900/50 rounded">
        <div>
          <div className="text-xs text-gray-500">Roll</div>
          <div className="text-2xl font-mono text-gray-200">18</div>
        </div>
        <div className="text-gray-600">vs</div>
        <div>
          <div className="text-xs text-gray-500">AC</div>
          <div className="text-2xl font-mono text-gray-400">15</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">Margin</div>
          <div className="text-2xl font-mono text-green-400">+3</div>
        </div>
      </div>

      <OutcomeBadge outcome="success" variant="large" />
    </div>
  ),
};

/**
 * All outcomes in a test results panel
 */
export const TestResultsPanel: Story = {
  render: () => {
    const results: Array<{
      skill: string;
      roll: number;
      dc: number;
      outcome: OutcomeType;
    }> = [
      { skill: "Perception", roll: 24, dc: 15, outcome: "critical_success" },
      { skill: "Stealth", roll: 17, dc: 14, outcome: "success" },
      { skill: "Persuasion", roll: 12, dc: 13, outcome: "partial" },
      { skill: "Athletics", roll: 8, dc: 15, outcome: "failure" },
      { skill: "Arcana", roll: 3, dc: 20, outcome: "critical_failure" },
    ];

    return (
      <div className="space-y-2 p-4 bg-gray-800 rounded-lg max-w-md">
        <h3 className="text-sm text-gray-400 mb-3">Recent Tests</h3>
        {results.map((result, i) => (
          <div
            key={i}
            className="flex items-center justify-between p-2 bg-gray-900/50 rounded"
          >
            <span className="text-sm text-gray-300">{result.skill}</span>
            <div className="flex items-center gap-3">
              <span className="text-sm font-mono text-gray-400">
                {result.roll} vs {result.dc}
              </span>
              <OutcomeBadge outcome={result.outcome} variant="compact" />
            </div>
          </div>
        ))}
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Example of outcome badges used in a test results history panel.",
      },
    },
  },
};
