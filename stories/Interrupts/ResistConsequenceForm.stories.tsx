import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ResistConsequenceForm } from "../../apps/web/src/components/interrupts/forms/ResistConsequenceForm";
import {
  interrupts,
  mockFormProps,
  createMockInterrupt,
} from "./_mocks";

/**
 * ResistConsequenceForm allows spending stress to reduce or negate consequences.
 * FitD-style resistance mechanic with ability selection.
 */
const meta: Meta<typeof ResistConsequenceForm> = {
  title: "Interrupts/ResistConsequenceForm",
  component: ResistConsequenceForm,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof ResistConsequenceForm>;

/**
 * Minor consequence (1 stress)
 */
export const Minor: Story = {
  args: {
    interrupt: interrupts.resistMinor,
    ...mockFormProps,
  },
};

/**
 * Moderate consequence (2 stress)
 */
export const Moderate: Story = {
  args: {
    interrupt: interrupts.resistModerate,
    ...mockFormProps,
  },
};

/**
 * Severe consequence (3 stress)
 */
export const Severe: Story = {
  args: {
    interrupt: interrupts.resistSevere,
    ...mockFormProps,
  },
};

/**
 * Physical damage (Body)
 */
export const PhysicalDamage: Story = {
  args: {
    interrupt: createMockInterrupt(
      "RESIST_CONSEQUENCE",
      "Resist physical damage?",
      {
        consequence: "The ogre's club slams into you for 3d8 bludgeoning damage",
        severity: "severe",
        resistAbility: "body",
        currentStress: 4,
        maxStress: 9,
        resistCost: 3,
        abilityModifier: 2,
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Mental attack (Mind)
 */
export const MentalAttack: Story = {
  args: {
    interrupt: createMockInterrupt(
      "RESIST_CONSEQUENCE",
      "Resist the psychic assault?",
      {
        consequence: "The mind flayer's psychic blast shatters your concentration",
        severity: "moderate",
        resistAbility: "mind",
        currentStress: 3,
        maxStress: 9,
        resistCost: 2,
        abilityModifier: 3,
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Fear effect (Resolve)
 */
export const FearEffect: Story = {
  args: {
    interrupt: createMockInterrupt(
      "RESIST_CONSEQUENCE",
      "Steel your resolve against the terror?",
      {
        consequence: "The dragon's presence fills you with supernatural dread",
        severity: "moderate",
        resistAbility: "resolve",
        currentStress: 5,
        maxStress: 9,
        resistCost: 2,
        abilityModifier: 1,
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Trap/hazard (Reflexes)
 */
export const TrapHazard: Story = {
  args: {
    interrupt: createMockInterrupt(
      "RESIST_CONSEQUENCE",
      "Dodge the trap?",
      {
        consequence: "Poisoned darts fire from the wall (2d6 + poison)",
        severity: "moderate",
        resistAbility: "reflexes",
        currentStress: 2,
        maxStress: 9,
        resistCost: 2,
        abilityModifier: 4,
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Low stress (safe to resist)
 */
export const LowStress: Story = {
  args: {
    interrupt: createMockInterrupt(
      "RESIST_CONSEQUENCE",
      "Resist this consequence?",
      {
        consequence: "The guard notices you're acting suspicious",
        severity: "minor",
        resistAbility: "reflexes",
        currentStress: 1,
        maxStress: 9,
        resistCost: 1,
        abilityModifier: 3,
      }
    ),
    ...mockFormProps,
  },
};

/**
 * High stress (risky to resist)
 */
export const HighStress: Story = {
  args: {
    interrupt: createMockInterrupt(
      "RESIST_CONSEQUENCE",
      "⚠️ Resisting will cost 3 stress!",
      {
        consequence: "The curse takes hold, draining your life force",
        severity: "severe",
        resistAbility: "resolve",
        currentStress: 6,
        maxStress: 9,
        resistCost: 3,
        abilityModifier: 1,
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Would cause trauma
 */
export const WouldCauseTrauma: Story = {
  args: {
    interrupt: createMockInterrupt(
      "RESIST_CONSEQUENCE",
      "⚠️ Resisting will trigger trauma!",
      {
        consequence: "The demon's claws tear through your defenses",
        severity: "severe",
        resistAbility: "body",
        currentStress: 7,
        maxStress: 9,
        resistCost: 3,
        abilityModifier: 2,
      }
    ),
    ...mockFormProps,
  },
};

/**
 * Various consequence scenarios
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-blue-400 mb-2">Minor (1 Stress)</div>
        <ResistConsequenceForm
          interrupt={interrupts.resistMinor}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-amber-400 mb-2">Moderate (2 Stress)</div>
        <ResistConsequenceForm
          interrupt={interrupts.resistModerate}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-red-400 mb-2">Severe (3 Stress)</div>
        <ResistConsequenceForm
          interrupt={interrupts.resistSevere}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};

/**
 * All ability types
 */
export const AllAbilities: Story = {
  render: () => (
    <div className="space-y-6 max-w-md">
      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">💪 Body</div>
        <ResistConsequenceForm
          interrupt={createMockInterrupt(
            "RESIST_CONSEQUENCE",
            "Resist with Body?",
            {
              consequence: "Physical damage incoming",
              severity: "moderate",
              resistAbility: "body",
              currentStress: 3,
              maxStress: 9,
              resistCost: 2,
              abilityModifier: 2,
            }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">🧠 Mind</div>
        <ResistConsequenceForm
          interrupt={createMockInterrupt(
            "RESIST_CONSEQUENCE",
            "Resist with Mind?",
            {
              consequence: "Mental assault",
              severity: "moderate",
              resistAbility: "mind",
              currentStress: 3,
              maxStress: 9,
              resistCost: 2,
              abilityModifier: 3,
            }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">🔥 Resolve</div>
        <ResistConsequenceForm
          interrupt={createMockInterrupt(
            "RESIST_CONSEQUENCE",
            "Resist with Resolve?",
            {
              consequence: "Fear effect",
              severity: "moderate",
              resistAbility: "resolve",
              currentStress: 3,
              maxStress: 9,
              resistCost: 2,
              abilityModifier: 1,
            }
          )}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-gray-800 rounded-lg">
        <div className="text-xs text-gray-400 mb-2">⚡ Reflexes</div>
        <ResistConsequenceForm
          interrupt={createMockInterrupt(
            "RESIST_CONSEQUENCE",
            "Resist with Reflexes?",
            {
              consequence: "Trap triggers",
              severity: "moderate",
              resistAbility: "reflexes",
              currentStress: 3,
              maxStress: 9,
              resistCost: 2,
              abilityModifier: 4,
            }
          )}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};
