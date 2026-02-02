import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { CombatActionForm } from "../../apps/web/src/components/interrupts/forms/CombatActionForm";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * CombatActionForm presents combat action options during a character's turn.
 * Includes standard actions with icons and optional target selection.
 */
const meta: Meta<typeof CombatActionForm> = {
  title: "Interrupts/CombatActionForm",
  component: CombatActionForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof CombatActionForm>;

/**
 * Default combat action selection
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.combatAction,
    ...mockFormProps,
  },
};

/**
 * Attack-focused options
 */
export const AttackFocused: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CHOOSE_COMBAT_ACTION",
      "Choose your attack",
      {
        actions: ["Melee Attack", "Ranged Attack", "Opportunity Attack", "Sneak Attack"],
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Defensive options
 */
export const DefensiveOptions: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CHOOSE_COMBAT_ACTION",
      "You're surrounded! How do you defend?",
      {
        actions: ["Defend", "Dodge", "Parry", "Take Cover"],
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Spellcaster options
 */
export const SpellcasterOptions: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CHOOSE_COMBAT_ACTION",
      "Your turn, wizard! What magic do you weave?",
      {
        actions: ["Cast Spell", "Cantrip", "Use Item", "Concentrate", "Move", "Disengage"],
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Rogue options
 */
export const RogueOptions: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CHOOSE_COMBAT_ACTION",
      "Strike from the shadows?",
      {
        actions: ["Sneak Attack", "Hide", "Disengage", "Use Item", "Help", "Ready"],
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Limited options (low resources)
 */
export const LimitedOptions: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CHOOSE_COMBAT_ACTION",
      "Your resources are depleted. What can you do?",
      {
        actions: ["Basic Attack", "Defend", "Flee"],
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Full action list
 */
export const FullActionList: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CHOOSE_COMBAT_ACTION",
      "You have many options available",
      {
        actions: [
          "Attack",
          "Cast Spell",
          "Use Ability",
          "Use Item",
          "Move",
          "Dash",
          "Disengage",
          "Dodge",
          "Hide",
          "Help",
          "Ready",
          "Search",
        ],
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Urgent situation
 */
export const UrgentSituation: Story = {
  args: {
    interrupt: createMockInterrupt(
      "CHOOSE_COMBAT_ACTION",
      "The dragon is about to breathe fire! Quick!",
      {
        actions: ["Take Cover", "Dodge", "Shield Ally", "Run"],
      }
    ),
    ...mockFormProps,
  },
};

/**
 * All combat scenarios
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">Standard Combat</div>
        <CombatActionForm
          interrupt={interrupts.combatAction}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-amber-400 mb-2">Spellcaster</div>
        <CombatActionForm
          interrupt={createMockInterrupt(
            "CHOOSE_COMBAT_ACTION",
            "Cast a spell or use an ability",
            { actions: ["Fireball", "Lightning Bolt", "Shield", "Counterspell"] }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-red-400 mb-2">Emergency</div>
        <CombatActionForm
          interrupt={createMockInterrupt(
            "CHOOSE_COMBAT_ACTION",
            "Critical situation! React now!",
            { actions: ["Dodge", "Block", "Counter", "Flee"] }
          )}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
