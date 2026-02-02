import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { RollTestForm } from "../../apps/web/src/components/interrupts/forms/RollTestForm";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * RollTestForm handles dice rolling for skill checks and tests.
 * Shows the roll result with visual dice animation.
 */
const meta: Meta<typeof RollTestForm> = {
  title: "Interrupts/RollTestForm",
  component: RollTestForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof RollTestForm>;

/**
 * Default skill test
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.rollTest,
    ...mockFormProps,
  },
};

/**
 * Stealth check
 */
export const StealthCheck: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "Make a Stealth check to avoid detection",
      { skill: "Stealth", difficulty: 15 }
    ),
    ...mockFormProps,
  },
};

/**
 * Perception check
 */
export const PerceptionCheck: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "Roll Perception to notice the hidden trap",
      { skill: "Perception", difficulty: 18 }
    ),
    ...mockFormProps,
  },
};

/**
 * Athletics check
 */
export const AthleticsCheck: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "Make an Athletics check to climb the wall",
      { skill: "Athletics", difficulty: 12 }
    ),
    ...mockFormProps,
  },
};

/**
 * Persuasion check
 */
export const PersuasionCheck: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "Roll Persuasion to convince the guard",
      { skill: "Persuasion", difficulty: 16 }
    ),
    ...mockFormProps,
  },
};

/**
 * Arcana check
 */
export const ArcanaCheck: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "Make an Arcana check to identify the magical item",
      { skill: "Arcana", difficulty: 14 }
    ),
    ...mockFormProps,
  },
};

/**
 * Easy difficulty
 */
export const EasyDifficulty: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "A simple task",
      { skill: "Acrobatics", difficulty: 8 }
    ),
    ...mockFormProps,
  },
};

/**
 * Hard difficulty
 */
export const HardDifficulty: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "A challenging endeavor",
      { skill: "Investigation", difficulty: 20 }
    ),
    ...mockFormProps,
  },
};

/**
 * Very hard difficulty
 */
export const VeryHardDifficulty: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "Nearly impossible feat",
      { skill: "Deception", difficulty: 25 }
    ),
    ...mockFormProps,
  },
};

/**
 * With modifier hint
 */
export const WithModifier: Story = {
  args: {
    interrupt: createMockInterrupt(
      "ROLL_TEST",
      "Roll Stealth (+7) to sneak past the guards",
      { skill: "Stealth", difficulty: 15 }
    ),
    ...mockFormProps,
  },
};

/**
 * Various skill checks
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Stealth (DC 15)</div>
        <RollTestForm
          interrupt={createMockInterrupt(
            "ROLL_TEST",
            "Sneak past the guards",
            { skill: "Stealth", difficulty: 15 }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Perception (DC 18)</div>
        <RollTestForm
          interrupt={createMockInterrupt(
            "ROLL_TEST",
            "Spot the hidden enemy",
            { skill: "Perception", difficulty: 18 }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Athletics (DC 12)</div>
        <RollTestForm
          interrupt={createMockInterrupt(
            "ROLL_TEST",
            "Jump across the chasm",
            { skill: "Athletics", difficulty: 12 }
          )}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
