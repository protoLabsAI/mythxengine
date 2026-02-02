import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  GMMovesSuggestion,
  GMMoveBadge,
  GMGuidancePanel,
  getSuggestedMoves,
  type GMMove,
} from "../../apps/web/src/components/game/GMMovesSuggestion";
import { OutcomeBadge } from "../../apps/web/src/components/game/OutcomeBadge";
import type { OutcomeType, Position } from "../../apps/web/src/components/game/OutcomeBadge";

/**
 * GMMovesSuggestion displays suggested GM moves based on outcome and position.
 * Uses the FitD-inspired move matrix from the engine.
 */
const meta: Meta<typeof GMMovesSuggestion> = {
  title: "Game/GMMovesSuggestion",
  component: GMMovesSuggestion,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    outcome: {
      control: "select",
      options: ["critical_success", "success", "partial", "failure", "critical_failure"],
    },
    position: {
      control: "select",
      options: ["controlled", "risky", "desperate"],
    },
    variant: {
      control: "select",
      options: ["default", "compact", "expanded"],
    },
    showHeader: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof GMMovesSuggestion>;

/**
 * Default GM moves suggestion
 */
export const Default: Story = {
  args: {
    outcome: "partial",
    position: "risky",
    variant: "default",
    showHeader: true,
  },
};

/**
 * Controlled position moves
 */
export const ControlledPosition: Story = {
  render: () => (
    <div className="space-y-6">
      <h3 className="text-sm text-gray-400">Controlled Position Moves</h3>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="partial" variant="compact" />
          <span className="text-xs text-gray-500">Controlled / Partial</span>
        </div>
        <GMMovesSuggestion outcome="partial" position="controlled" />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="failure" variant="compact" />
          <span className="text-xs text-gray-500">Controlled / Failure</span>
        </div>
        <GMMovesSuggestion outcome="failure" position="controlled" />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="critical_failure" variant="compact" />
          <span className="text-xs text-gray-500">Controlled / Critical Failure</span>
        </div>
        <GMMovesSuggestion outcome="critical_failure" position="controlled" />
      </div>
    </div>
  ),
};

/**
 * Risky position moves
 */
export const RiskyPosition: Story = {
  render: () => (
    <div className="space-y-6">
      <h3 className="text-sm text-gray-400">Risky Position Moves</h3>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="partial" variant="compact" />
          <span className="text-xs text-gray-500">Risky / Partial</span>
        </div>
        <GMMovesSuggestion outcome="partial" position="risky" />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="failure" variant="compact" />
          <span className="text-xs text-gray-500">Risky / Failure</span>
        </div>
        <GMMovesSuggestion outcome="failure" position="risky" />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="critical_failure" variant="compact" />
          <span className="text-xs text-gray-500">Risky / Critical Failure</span>
        </div>
        <GMMovesSuggestion outcome="critical_failure" position="risky" />
      </div>
    </div>
  ),
};

/**
 * Desperate position moves
 */
export const DesperatePosition: Story = {
  render: () => (
    <div className="space-y-6">
      <h3 className="text-sm text-gray-400">Desperate Position Moves</h3>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="partial" variant="compact" />
          <span className="text-xs text-gray-500">Desperate / Partial</span>
        </div>
        <GMMovesSuggestion outcome="partial" position="desperate" />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="failure" variant="compact" />
          <span className="text-xs text-gray-500">Desperate / Failure</span>
        </div>
        <GMMovesSuggestion outcome="failure" position="desperate" />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="critical_failure" variant="compact" />
          <span className="text-xs text-gray-500">Desperate / Critical Failure</span>
        </div>
        <GMMovesSuggestion outcome="critical_failure" position="desperate" />
      </div>
    </div>
  ),
};

/**
 * Variant styles
 */
export const Variants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div>
        <div className="text-xs text-gray-400 mb-2">Compact</div>
        <GMMovesSuggestion
          outcome="failure"
          position="risky"
          variant="compact"
        />
      </div>

      <div>
        <div className="text-xs text-gray-400 mb-2">Default</div>
        <GMMovesSuggestion
          outcome="failure"
          position="risky"
          variant="default"
        />
      </div>

      <div>
        <div className="text-xs text-gray-400 mb-2">Expanded</div>
        <GMMovesSuggestion
          outcome="failure"
          position="risky"
          variant="expanded"
        />
      </div>
    </div>
  ),
};

/**
 * No moves for success outcomes
 */
export const SuccessNoMoves: Story = {
  render: () => (
    <div className="space-y-4">
      <h3 className="text-sm text-gray-400">Success Outcomes (No Moves)</h3>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="critical_success" variant="compact" />
        </div>
        <GMMovesSuggestion outcome="critical_success" position="risky" />
        <div className="text-xs text-gray-500 mt-2">
          (No GM moves suggested for full success)
        </div>
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="flex items-center gap-2 mb-3">
          <OutcomeBadge outcome="success" variant="compact" />
        </div>
        <GMMovesSuggestion outcome="success" position="risky" />
        <div className="text-xs text-gray-500 mt-2">
          (No GM moves suggested for full success)
        </div>
      </div>
    </div>
  ),
};

// ============ GM Move Badge Stories ============

/**
 * Individual GM move badges
 */
export const GMMoveBadges: Story = {
  render: () => {
    const moves: GMMove[] = [
      "reveal_unwelcome_truth",
      "show_signs_of_doom",
      "offer_hard_bargain",
      "tick_clock",
      "separate_party",
      "put_someone_in_spot",
      "use_their_flaw",
      "drain_resources",
      "turn_move_against_them",
      "inflict_harm",
    ];

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400">All GM Moves</h3>
        <div className="flex flex-wrap gap-2 max-w-md">
          {moves.map((move) => (
            <GMMoveBadge key={move} move={move} />
          ))}
        </div>
      </div>
    );
  },
};

/**
 * GM moves by severity
 */
export const MovesBySeverity: Story = {
  render: () => {
    const mild: GMMove[] = ["reveal_unwelcome_truth", "show_signs_of_doom"];
    const moderate: GMMove[] = [
      "offer_hard_bargain",
      "tick_clock",
      "separate_party",
      "put_someone_in_spot",
      "use_their_flaw",
      "drain_resources",
    ];
    const severe: GMMove[] = ["turn_move_against_them", "inflict_harm"];

    return (
      <div className="space-y-6 max-w-md">
        <div>
          <div className="text-xs text-blue-400 mb-2">Mild Severity</div>
          <div className="flex flex-wrap gap-2">
            {mild.map((move) => (
              <GMMoveBadge key={move} move={move} />
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs text-amber-400 mb-2">Moderate Severity</div>
          <div className="flex flex-wrap gap-2">
            {moderate.map((move) => (
              <GMMoveBadge key={move} move={move} />
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs text-red-400 mb-2">Severe</div>
          <div className="flex flex-wrap gap-2">
            {severe.map((move) => (
              <GMMoveBadge key={move} move={move} />
            ))}
          </div>
        </div>
      </div>
    );
  },
};

// ============ GM Guidance Panel Stories ============

/**
 * Full GM guidance panel
 */
export const GuidancePanel: Story = {
  render: () => (
    <div className="space-y-4 max-w-md">
      <h3 className="text-sm text-gray-400">GM Guidance Panel</h3>
      <GMGuidancePanel outcome="partial" position="risky" />
    </div>
  ),
};

/**
 * Guidance panel with custom text
 */
export const GuidancePanelCustom: Story = {
  render: () => (
    <div className="max-w-md">
      <GMGuidancePanel
        outcome="failure"
        position="desperate"
        guidance="The ritual backfires spectacularly. The protective circle shatters,
        releasing the bound entity. The characters must now deal with immediate
        consequences while the creature tests its new freedom."
      />
    </div>
  ),
};

/**
 * Roll result with GM guidance
 */
export const RollResultWithGuidance: Story = {
  render: () => (
    <div className="p-4 bg-gray-800 rounded-lg max-w-md">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-medium text-gray-200">
          Stealth Check
        </h3>
        <OutcomeBadge outcome="partial" />
      </div>

      <div className="flex items-center gap-4 p-3 bg-gray-900/50 rounded mb-4">
        <div>
          <div className="text-xs text-gray-500">Roll</div>
          <div className="text-xl font-mono text-gray-200">12</div>
        </div>
        <div className="text-gray-600">vs</div>
        <div>
          <div className="text-xs text-gray-500">DC</div>
          <div className="text-xl font-mono text-gray-400">15</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">Margin</div>
          <div className="text-xl font-mono text-amber-400">-3</div>
        </div>
      </div>

      <GMGuidancePanel
        outcome="partial"
        position="risky"
        guidance="You slip past the first guard, but the second one catches movement
        from the corner of their eye. You have a moment before they fully turn around."
      />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Roll result display with integrated GM guidance panel.",
      },
    },
  },
};

/**
 * Move matrix reference
 */
export const MoveMatrix: Story = {
  render: () => {
    const outcomes: OutcomeType[] = ["partial", "failure", "critical_failure"];
    const positions: Position[] = ["controlled", "risky", "desperate"];

    return (
      <div className="p-4 bg-gray-800 rounded-lg">
        <h3 className="text-sm font-medium text-gray-200 mb-4">
          GM Move Matrix
        </h3>

        <div className="space-y-6">
          {positions.map((pos) => (
            <div key={pos}>
              <h4 className="text-xs text-gray-400 uppercase mb-2 capitalize">
                {pos} Position
              </h4>
              <div className="space-y-2">
                {outcomes.map((outcome) => {
                  const moves = getSuggestedMoves(outcome, pos);
                  if (moves.length === 0) return null;

                  return (
                    <div
                      key={outcome}
                      className="flex items-start gap-2 p-2 bg-gray-900/50 rounded"
                    >
                      <OutcomeBadge outcome={outcome} variant="mini" animate={false} />
                      <div className="flex flex-wrap gap-1">
                        {moves.map((move) => (
                          <GMMoveBadge key={move} move={move} variant="compact" />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Complete reference showing all GM moves by position and outcome.",
      },
    },
  },
};
