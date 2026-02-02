import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PositionEffectForm } from "../../apps/web/src/components/interrupts/forms/PositionEffectForm";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * PositionEffectForm allows the GM to set position and effect before a roll.
 * FitD-style risk/reward framing.
 */
const meta: Meta<typeof PositionEffectForm> = {
  title: "Interrupts/PositionEffectForm",
  component: PositionEffectForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof PositionEffectForm>;

/**
 * Default position/effect selection
 */
export const Default: Story = {
  args: {
    interrupt: interrupts.positionEffect,
    ...mockFormProps,
  },
};

/**
 * Controlled approach (safe)
 */
export const ControlledApproach: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "Set position and effect for this careful approach",
      {
        action: "Picking the lock carefully",
        characterName: "Luna",
        suggestedPosition: "controlled",
        suggestedEffect: "standard",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Risky standard (default)
 */
export const RiskyStandard: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "Standard risk situation",
      {
        action: "Climbing the wall",
        characterName: "Theron",
        suggestedPosition: "risky",
        suggestedEffect: "standard",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Desperate situation
 */
export const DesperateSituation: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "High stakes situation",
      {
        action: "Escaping the collapsing building",
        characterName: "Elara",
        suggestedPosition: "desperate",
        suggestedEffect: "standard",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Limited effect
 */
export const LimitedEffect: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "Reduced impact expected",
      {
        action: "Convincing a hostile NPC",
        characterName: "Grimrok",
        suggestedPosition: "risky",
        suggestedEffect: "limited",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Great effect
 */
export const GreatEffect: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "Advantageous situation",
      {
        action: "Attacking from surprise",
        characterName: "Luna",
        suggestedPosition: "controlled",
        suggestedEffect: "great",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Combat positioning
 */
export const CombatPositioning: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "Set combat position and effect",
      {
        action: "Flanking attack on the orc",
        characterName: "Theron",
        suggestedPosition: "risky",
        suggestedEffect: "great",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Stealth positioning
 */
export const StealthPositioning: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "Set stealth approach",
      {
        action: "Sneaking past the guards",
        characterName: "Elara",
        suggestedPosition: "controlled",
        suggestedEffect: "standard",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Desperate with great effect
 */
export const HighRiskHighReward: Story = {
  args: {
    interrupt: createMockInterrupt(
      "SET_POSITION_EFFECT",
      "High risk, high reward situation",
      {
        action: "Leaping across the chasm to grab the treasure",
        characterName: "Theron",
        suggestedPosition: "desperate",
        suggestedEffect: "great",
      }
    ),
    ...mockFormProps,
  },
};

/**
 * All position/effect combinations
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-blue-400 mb-2">Controlled Approach</div>
        <PositionEffectForm
          interrupt={createMockInterrupt(
            "SET_POSITION_EFFECT",
            "Safe approach",
            {
              action: "Careful lockpicking",
              suggestedPosition: "controlled",
              suggestedEffect: "standard",
            }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-amber-400 mb-2">Risky Standard</div>
        <PositionEffectForm
          interrupt={createMockInterrupt(
            "SET_POSITION_EFFECT",
            "Standard risk",
            {
              action: "Climbing the tower",
              suggestedPosition: "risky",
              suggestedEffect: "standard",
            }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-red-400 mb-2">Desperate Gambit</div>
        <PositionEffectForm
          interrupt={createMockInterrupt(
            "SET_POSITION_EFFECT",
            "Do or die",
            {
              action: "Leaping through the closing portal",
              suggestedPosition: "desperate",
              suggestedEffect: "great",
            }
          )}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
