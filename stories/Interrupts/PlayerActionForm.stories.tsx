import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PlayerActionForm } from "../../apps/web/src/components/interrupts/forms/PlayerActionForm";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * PlayerActionForm allows players to propose free-form actions with optional suggestions.
 * Used during exploration and roleplay scenes.
 */
const meta: Meta<typeof PlayerActionForm> = {
  title: "Interrupts/PlayerActionForm",
  component: PlayerActionForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof PlayerActionForm>;

/**
 * Default player action prompt
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.playerAction,
    ...mockFormProps,
  },
};

/**
 * Exploration scene
 */
export const Exploration: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PROPOSE_ACTION",
      "You stand before the ancient ruins. What do you do?"
    ),
    ...mockFormProps,
  },
};

/**
 * Social encounter
 */
export const SocialEncounter: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PROPOSE_ACTION",
      "The merchant eyes you suspiciously. How do you approach?"
    ),
    ...mockFormProps,
  },
};

/**
 * Puzzle scenario
 */
export const Puzzle: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PROPOSE_ACTION",
      "Before you is a complex mechanism with gears and levers. What's your approach?"
    ),
    ...mockFormProps,
  },
};

/**
 * Stealth scenario
 */
export const Stealth: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PROPOSE_ACTION",
      "Guards patrol the corridor ahead. How do you proceed?"
    ),
    ...mockFormProps,
  },
};

/**
 * Roleplay moment
 */
export const Roleplay: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PROPOSE_ACTION",
      "Your fallen companion lies before you. How does your character react?"
    ),
    ...mockFormProps,
  },
};

/**
 * Discovery
 */
export const Discovery: Story = {
  args: {
    interrupt: createMockInterrupt(
      "PROPOSE_ACTION",
      "You've found a hidden compartment in the desk. What do you do?"
    ),
    ...mockFormProps,
  },
};

/**
 * Various action scenarios
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">General</div>
        <PlayerActionForm
          interrupt={interrupts.playerAction}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Exploration</div>
        <PlayerActionForm
          interrupt={createMockInterrupt(
            "PROPOSE_ACTION",
            "The dungeon splits into three passages. What do you do?"
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Social</div>
        <PlayerActionForm
          interrupt={createMockInterrupt(
            "PROPOSE_ACTION",
            "The king awaits your response. What do you say?"
          )}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
