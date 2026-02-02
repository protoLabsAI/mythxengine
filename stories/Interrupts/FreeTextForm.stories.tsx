import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { FreeTextForm } from "../../apps/web/src/components/interrupts/forms/FreeTextForm";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * FreeTextForm allows free-form text input from the player.
 * Used for dialogue, descriptions, and open-ended responses.
 */
const meta: Meta<typeof FreeTextForm> = {
  title: "Interrupts/FreeTextForm",
  component: FreeTextForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof FreeTextForm>;

/**
 * Default free text input
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.freeText,
    ...mockFormProps,
  },
};

/**
 * Action description prompt
 */
export const ActionDescription: Story = {
  args: {
    interrupt: interrupts.freeTextDescription,
    ...mockFormProps,
  },
};

/**
 * Dialogue input
 */
export const Dialogue: Story = {
  args: {
    interrupt: createMockInterrupt(
      "FREE_TEXT",
      "What do you say to the mysterious stranger?"
    ),
    ...mockFormProps,
  },
};

/**
 * Character backstory
 */
export const Backstory: Story = {
  args: {
    interrupt: createMockInterrupt(
      "FREE_TEXT",
      "Describe a formative moment from your character's past"
    ),
    ...mockFormProps,
  },
};

/**
 * Investigation description
 */
export const Investigation: Story = {
  args: {
    interrupt: createMockInterrupt(
      "FREE_TEXT",
      "How do you search the room?"
    ),
    ...mockFormProps,
  },
};

/**
 * Combat description
 */
export const CombatDescription: Story = {
  args: {
    interrupt: createMockInterrupt(
      "FREE_TEXT",
      "Describe how you attack the orc chieftain"
    ),
    ...mockFormProps,
  },
};

/**
 * Spell casting flavor
 */
export const SpellFlavor: Story = {
  args: {
    interrupt: createMockInterrupt(
      "FREE_TEXT",
      "Describe how you cast Fireball"
    ),
    ...mockFormProps,
  },
};

/**
 * Negotiation
 */
export const Negotiation: Story = {
  args: {
    interrupt: createMockInterrupt(
      "FREE_TEXT",
      "What deal do you propose to the merchant?"
    ),
    ...mockFormProps,
  },
};

/**
 * Long prompt
 */
export const LongPrompt: Story = {
  args: {
    interrupt: createMockInterrupt(
      "FREE_TEXT",
      "The ancient spirit appears before you, its ethereal form shifting between countless faces of those who came before. It speaks in a voice that echoes through time itself: 'Traveler, you seek passage through my domain. Tell me, what is the true purpose of your journey?'"
    ),
    ...mockFormProps,
  },
};

/**
 * Various free text scenarios
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Dialogue</div>
        <FreeTextForm
          interrupt={createMockInterrupt("FREE_TEXT", "What do you say?")}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Action Description</div>
        <FreeTextForm
          interrupt={createMockInterrupt("FREE_TEXT", "Describe your action")}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Investigation</div>
        <FreeTextForm
          interrupt={createMockInterrupt("FREE_TEXT", "How do you investigate the crime scene?")}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
