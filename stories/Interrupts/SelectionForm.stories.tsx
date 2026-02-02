import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { SelectionForm } from "../../apps/web/src/components/interrupts/forms/SelectionForm";
import {
  interrupts,
  mockFormProps,
  createMockInterrupt,
} from "./_mocks";

/**
 * SelectionForm presents a list of options for the user to choose from.
 * Used for action selection, target selection, and other choices.
 */
const meta: Meta<typeof SelectionForm> = {
  title: "Interrupts/SelectionForm",
  component: SelectionForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof SelectionForm>;

/**
 * Default selection with descriptions
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.selection,
    ...mockFormProps,
  },
};

/**
 * Target selection (simple labels)
 */
export const TargetSelection: Story = {
  args: {
    interrupt: interrupts.selectionTargets,
    ...mockFormProps,
  },
};

/**
 * Item selection
 */
export const ItemSelection: Story = {
  args: {
    interrupt: interrupts.selectionItems,
    ...mockFormProps,
  },
};

/**
 * With disabled options
 */
export const WithDisabledOptions: Story = {
  args: {
    interrupt: createMockInterrupt("SELECTION", "Choose your path", {
      options: [
        { id: "north", label: "Go North", description: "A dark forest" },
        { id: "south", label: "Go South", description: "The way you came" },
        { id: "east", label: "Go East", description: "Blocked by rubble", disabled: true },
        { id: "west", label: "Go West", description: "A river crossing" },
      ],
    }),
    ...mockFormProps,
  },
};

/**
 * Few options (simple choice)
 */
export const FewOptions: Story = {
  args: {
    interrupt: createMockInterrupt("SELECTION", "Which hand?", {
      options: [
        { id: "left", label: "Left" },
        { id: "right", label: "Right" },
      ],
    }),
    ...mockFormProps,
  },
};

/**
 * Many options (scrollable list)
 */
export const ManyOptions: Story = {
  args: {
    interrupt: createMockInterrupt("SELECTION", "Choose a spell to cast", {
      options: [
        { id: "fireball", label: "Fireball", description: "8d6 fire damage" },
        { id: "lightning", label: "Lightning Bolt", description: "8d6 lightning damage" },
        { id: "ice-storm", label: "Ice Storm", description: "2d8 bludgeoning + 4d6 cold" },
        { id: "hold-person", label: "Hold Person", description: "Paralyze a humanoid" },
        { id: "invisibility", label: "Invisibility", description: "Turn invisible" },
        { id: "fly", label: "Fly", description: "Gain flying speed" },
        { id: "haste", label: "Haste", description: "Double speed and extra action" },
        { id: "counterspell", label: "Counterspell", description: "Interrupt a spell" },
      ],
    }),
    ...mockFormProps,
  },
};

/**
 * Dialogue options
 */
export const DialogueOptions: Story = {
  args: {
    interrupt: createMockInterrupt("SELECTION", "How do you respond to the merchant?", {
      options: [
        { id: "agree", label: "Accept the deal", description: "Pay 50 gold" },
        { id: "negotiate", label: "Try to negotiate", description: "Persuasion check" },
        { id: "threaten", label: "Threaten them", description: "Intimidation check" },
        { id: "leave", label: "Walk away", description: "End conversation" },
      ],
    }),
    ...mockFormProps,
  },
};

/**
 * Class selection (character creation)
 */
export const ClassSelection: Story = {
  args: {
    interrupt: createMockInterrupt("SELECTION", "Choose your class", {
      options: [
        { id: "warrior", label: "Warrior", description: "Master of weapons and armor" },
        { id: "mage", label: "Mage", description: "Wielder of arcane power" },
        { id: "rogue", label: "Rogue", description: "Expert in stealth and trickery" },
        { id: "cleric", label: "Cleric", description: "Divine healer and protector" },
      ],
    }),
    ...mockFormProps,
  },
};

/**
 * Skill selection
 */
export const SkillSelection: Story = {
  args: {
    interrupt: createMockInterrupt("SELECTION", "Which skill do you use?", {
      options: [
        { id: "athletics", label: "Athletics (+5)", description: "Physical prowess" },
        { id: "acrobatics", label: "Acrobatics (+3)", description: "Balance and agility" },
        { id: "stealth", label: "Stealth (+7)", description: "Moving unseen" },
        { id: "perception", label: "Perception (+4)", description: "Noticing details" },
      ],
    }),
    ...mockFormProps,
  },
};

/**
 * All selection variants
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Actions</div>
        <SelectionForm
          interrupt={interrupts.selection}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Targets</div>
        <SelectionForm
          interrupt={interrupts.selectionTargets}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Items</div>
        <SelectionForm
          interrupt={interrupts.selectionItems}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
