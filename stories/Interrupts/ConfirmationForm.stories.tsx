import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ConfirmationForm } from "../../apps/web/src/components/interrupts/forms/ConfirmationForm";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * ConfirmationForm presents a yes/no question to the user.
 * Used for confirming dangerous or significant actions.
 */
const meta: Meta<typeof ConfirmationForm> = {
  title: "Interrupts/ConfirmationForm",
  component: ConfirmationForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof ConfirmationForm>;

/**
 * Default confirmation dialog
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.confirmation,
    ...mockFormProps,
  },
};

/**
 * Dangerous action confirmation
 */
export const Dangerous: Story = {
  args: {
    interrupt: interrupts.confirmationDangerous,
    ...mockFormProps,
  },
};

/**
 * Simple question
 */
export const SimpleQuestion: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CONFIRMATION",
      "Open the mysterious chest?"
    ),
    ...mockFormProps,
  },
};

/**
 * With default answer true
 */
export const DefaultYes: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CONFIRMATION",
      "Continue the investigation?",
      { defaultAnswer: true }
    ),
    ...mockFormProps,
  },
};

/**
 * Long prompt text
 */
export const LongPrompt: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CONFIRMATION",
      "The ancient door before you is covered in warning runes. The last person who opened it was never seen again. The air grows cold as you approach. Are you absolutely certain you want to open this door?"
    ),
    ...mockFormProps,
  },
};

/**
 * Combat decision
 */
export const CombatDecision: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CONFIRMATION",
      "Use your last healing potion now?"
    ),
    ...mockFormProps,
  },
};

/**
 * Party decision
 */
export const PartyDecision: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CONFIRMATION",
      "Split up the party to cover more ground?"
    ),
    ...mockFormProps,
  },
};

/**
 * Multiple confirmation forms showing different scenarios
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Standard Confirmation</div>
        <ConfirmationForm
          interrupt={interrupts.confirmation}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-red-400 mb-2">Dangerous Action</div>
        <ConfirmationForm
          interrupt={interrupts.confirmationDangerous}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Simple Choice</div>
        <ConfirmationForm
          interrupt={createMockInterrupt("CONFIRMATION", "Rest for the night?")}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
