import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PushRollForm } from "../../apps/web/src/components/interrupts/forms/PushRollForm";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * PushRollForm allows spending stress to improve a failed/partial roll.
 * FitD-style pushing mechanic with stress cost visualization.
 */
const meta: Meta<typeof PushRollForm> = {
  title: "Interrupts/PushRollForm",
  component: PushRollForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof PushRollForm>;

/**
 * Default push roll (partial success)
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.pushRoll,
    ...mockFormProps,
  },
};

/**
 * Push roll with high stress (risky)
 */
export const HighStress: Story = {
  args: {
    interrupt: interrupts.pushRollHighStress,
    ...mockFormProps,
  },
};

/**
 * Push roll with low stress (safe to push)
 */
export const LowStress: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PUSH_ROLL",
      "Your roll was a partial success. Push for better?",
      {
        currentOutcome: "partial",
        originalRoll: 13,
        difficulty: 15,
        skill: "Stealth",
        currentStress: 1,
        maxStress: 9,
        pushCost: 2,
        bonusDice: "1d6",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Push roll from failure
 */
export const FromFailure: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PUSH_ROLL",
      "You failed. Spend stress to push the roll?",
      {
        currentOutcome: "failure",
        originalRoll: 8,
        difficulty: 15,
        skill: "Athletics",
        currentStress: 3,
        maxStress: 9,
        pushCost: 2,
        bonusDice: "1d6",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Push roll near trauma threshold
 */
export const NearTrauma: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PUSH_ROLL",
      "⚠️ Warning: Pushing will risk trauma!",
      {
        currentOutcome: "partial",
        originalRoll: 12,
        difficulty: 15,
        skill: "Deception",
        currentStress: 7, // Will hit 9 (trauma) if pushed
        maxStress: 9,
        pushCost: 2,
        bonusDice: "1d6",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Push roll at trauma (cannot push)
 */
export const AtTrauma: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PUSH_ROLL",
      "You cannot push - you're at maximum stress!",
      {
        currentOutcome: "failure",
        originalRoll: 6,
        difficulty: 15,
        skill: "Persuasion",
        currentStress: 9,
        maxStress: 9,
        pushCost: 2,
        bonusDice: "1d6",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Critical failure (might want to push)
 */
export const CriticalFailure: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PUSH_ROLL",
      "Critical failure! Push to try again?",
      {
        currentOutcome: "critical_failure",
        originalRoll: 1,
        difficulty: 15,
        skill: "Arcana",
        currentStress: 4,
        maxStress: 9,
        pushCost: 2,
        bonusDice: "1d6",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Combat push (attack roll)
 */
export const CombatPush: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PUSH_ROLL",
      "Your attack was only a partial hit. Push for more damage?",
      {
        currentOutcome: "partial",
        originalRoll: 14,
        difficulty: 15,
        skill: "Attack",
        currentStress: 2,
        maxStress: 9,
        pushCost: 2,
        bonusDice: "1d6",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Various push scenarios
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-green-400 mb-2">Safe to Push (Low Stress)</div>
        <PushRollForm
          interrupt={createMockInterrupt(
            "PUSH_ROLL",
            "Push this partial success?",
            {
              currentOutcome: "partial",
              originalRoll: 13,
              difficulty: 15,
              skill: "Stealth",
              currentStress: 2,
              maxStress: 9,
              pushCost: 2,
              bonusDice: "1d6",
            }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-amber-400 mb-2">Moderate Risk</div>
        <PushRollForm
          interrupt={createMockInterrupt(
            "PUSH_ROLL",
            "Push this failure?",
            {
              currentOutcome: "failure",
              originalRoll: 8,
              difficulty: 15,
              skill: "Athletics",
              currentStress: 5,
              maxStress: 9,
              pushCost: 2,
              bonusDice: "1d6",
            }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-red-400 mb-2">Danger! Near Trauma</div>
        <PushRollForm
          interrupt={createMockInterrupt(
            "PUSH_ROLL",
            "⚠️ Push risks trauma!",
            {
              currentOutcome: "partial",
              originalRoll: 12,
              difficulty: 15,
              skill: "Deception",
              currentStress: 7,
              maxStress: 9,
              pushCost: 2,
              bonusDice: "1d6",
            }
          )}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
