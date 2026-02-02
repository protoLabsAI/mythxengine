import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { InterruptRouter } from "../../apps/web/src/components/interrupts/InterruptRouter";
import { interrupts, mockFormProps } from "./_mocks";

/**
 * InterruptRouter routes interrupt requests to the appropriate form component.
 * This is the main dispatch mechanism for all interrupt types.
 */
const meta: Meta<typeof InterruptRouter> = {
  title: "Interrupts/InterruptRouter",
  component: InterruptRouter,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof InterruptRouter>;

/**
 * All interrupt types showcase
 */
export const AllTypes: Story = {
  render: () => (
    <div className="space-y-8 max-w-md">
      <h2 className="text-lg font-medium text-[var(--foreground)] font-pixel mb-4">
        All Interrupt Types
      </h2>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">CONFIRMATION</div>
        <InterruptRouter
          interrupt={interrupts.confirmation}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">SELECTION</div>
        <InterruptRouter
          interrupt={interrupts.selection}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">FREE_TEXT</div>
        <InterruptRouter
          interrupt={interrupts.freeText}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">PROPOSE_ACTION</div>
        <InterruptRouter
          interrupt={interrupts.playerAction}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">CHOOSE_COMBAT_ACTION</div>
        <InterruptRouter
          interrupt={interrupts.combatAction}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">ROLL_TEST</div>
        <InterruptRouter
          interrupt={interrupts.rollTest}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">SET_POSITION_EFFECT</div>
        <InterruptRouter
          interrupt={interrupts.positionEffect}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">PUSH_ROLL</div>
        <InterruptRouter
          interrupt={interrupts.pushRoll}
          {...mockFormProps}
        />
      </div>

      <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">RESIST_CONSEQUENCE</div>
        <InterruptRouter
          interrupt={interrupts.resistMinor}
          {...mockFormProps}
        />
      </div>
    </div>
  ),
};

/**
 * Confirmation type
 */
export const Confirmation: Story = {
  args: {
    interrupt: interrupts.confirmation,
    ...mockFormProps,
  },
};

/**
 * Selection type
 */
export const Selection: Story = {
  args: {
    interrupt: interrupts.selection,
    ...mockFormProps,
  },
};

/**
 * Free text type
 */
export const FreeText: Story = {
  args: {
    interrupt: interrupts.freeText,
    ...mockFormProps,
  },
};

/**
 * Player action type
 */
export const PlayerAction: Story = {
  args: {
    interrupt: interrupts.playerAction,
    ...mockFormProps,
  },
};

/**
 * Combat action type
 */
export const CombatAction: Story = {
  args: {
    interrupt: interrupts.combatAction,
    ...mockFormProps,
  },
};

/**
 * Roll test type
 */
export const RollTest: Story = {
  args: {
    interrupt: interrupts.rollTest,
    ...mockFormProps,
  },
};

/**
 * Position effect type
 */
export const PositionEffect: Story = {
  args: {
    interrupt: interrupts.positionEffect,
    ...mockFormProps,
  },
};

/**
 * Push roll type
 */
export const PushRoll: Story = {
  args: {
    interrupt: interrupts.pushRoll,
    ...mockFormProps,
  },
};

/**
 * Resist consequence type
 */
export const ResistConsequence: Story = {
  args: {
    interrupt: interrupts.resistMinor,
    ...mockFormProps,
  },
};

/**
 * Unknown type falls back to FreeTextForm
 */
export const UnknownTypeFallback: Story = {
  render: () => (
    <div className="p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30 max-w-md">
      <div className="text-xs text-[var(--foreground-muted)] font-pixel mb-2">Unknown Type (Fallback)</div>
      <InterruptRouter
        interrupt={{
          id: "test",
          // @ts-expect-error - testing unknown type fallback
          type: "UNKNOWN_TYPE",
          prompt: "This unknown type falls back to FreeTextForm",
          timestamp: Date.now(),
        }}
        {...mockFormProps}
      />
    </div>
  ),
};
