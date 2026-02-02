import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { InterruptRouter } from "../../apps/web/src/components/interrupts/InterruptRouter";
import { interrupts, mockFormProps, createMockInterrupt } from "./_mocks";

/**
 * InterruptOverlay is the modal container for interrupt requests.
 * It uses the InterruptContext to manage state.
 *
 * Note: The actual InterruptOverlay requires InterruptProvider context.
 * These stories show the InterruptRouter within a styled container
 * to demonstrate the overlay appearance.
 */
const meta: Meta = {
  title: "Interrupts/InterruptOverlay",
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj;

/**
 * Simulated overlay appearance with GlyphKit pixel-perfect styling
 */
const OverlayContainer = ({
  children,
  remainingTime,
}: {
  children: React.ReactNode;
  remainingTime?: number;
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm min-h-screen">
    <div className="max-w-lg w-full mx-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none shadow-2xl">
      {/* Header */}
      <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-yellow-400 animate-pulse">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-label="Warning">
              <title>Warning</title>
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                clipRule="evenodd"
              />
            </svg>
          </span>
          <span className="text-sm font-pixel font-medium text-[var(--foreground)]">
            Action Required
          </span>
        </div>

        {remainingTime !== undefined && (
          <div
            className={`text-xs font-pixel px-2 py-1 rounded-none border-2 ${
              remainingTime <= 5
                ? "bg-red-500/20 text-red-400 border-red-500/30 animate-pulse"
                : "bg-[var(--surface-elevated)] text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30"
            }`}
          >
            {remainingTime}s
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-4">{children}</div>

      {/* Footer */}
      <div className="px-4 py-2 bg-[var(--background)]/50 border-t-2 border-[var(--foreground-muted)]/30 text-xs font-pixel text-[var(--foreground-muted)]">
        Press ESC to cancel
      </div>
    </div>
  </div>
);

/**
 * Default overlay with confirmation
 */
export const Default: Story = {
  render: () => (
    <OverlayContainer remainingTime={30}>
      <p className="text-[var(--foreground)] mb-4">{interrupts.confirmation.prompt}</p>
      <InterruptRouter interrupt={interrupts.confirmation} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Overlay with selection form
 */
export const WithSelection: Story = {
  render: () => (
    <OverlayContainer remainingTime={45}>
      <p className="text-[var(--foreground)] mb-4">{interrupts.selection.prompt}</p>
      <InterruptRouter interrupt={interrupts.selection} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Overlay with combat action
 */
export const WithCombatAction: Story = {
  render: () => (
    <OverlayContainer remainingTime={60}>
      <p className="text-[var(--foreground)] mb-4">{interrupts.combatAction.prompt}</p>
      <InterruptRouter interrupt={interrupts.combatAction} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Overlay with roll test
 */
export const WithRollTest: Story = {
  render: () => (
    <OverlayContainer>
      <p className="text-[var(--foreground)] mb-4">{interrupts.rollTest.prompt}</p>
      <InterruptRouter interrupt={interrupts.rollTest} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Overlay with position/effect selector
 */
export const WithPositionEffect: Story = {
  render: () => (
    <OverlayContainer remainingTime={90}>
      <p className="text-[var(--foreground)] mb-4">{interrupts.positionEffect.prompt}</p>
      <InterruptRouter interrupt={interrupts.positionEffect} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Overlay with push roll
 */
export const WithPushRoll: Story = {
  render: () => (
    <OverlayContainer remainingTime={15}>
      <p className="text-[var(--foreground)] mb-4">{interrupts.pushRoll.prompt}</p>
      <InterruptRouter interrupt={interrupts.pushRoll} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Overlay with resist consequence
 */
export const WithResistConsequence: Story = {
  render: () => (
    <OverlayContainer remainingTime={10}>
      <p className="text-[var(--foreground)] mb-4">{interrupts.resistModerate.prompt}</p>
      <InterruptRouter interrupt={interrupts.resistModerate} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Low timeout warning state
 */
export const LowTimeoutWarning: Story = {
  render: () => (
    <OverlayContainer remainingTime={5}>
      <p className="text-[var(--foreground)] mb-4">{interrupts.combatAction.prompt}</p>
      <InterruptRouter interrupt={interrupts.combatAction} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Critical timeout (about to expire)
 */
export const CriticalTimeout: Story = {
  render: () => {
    const interrupt = createMockInterrupt("CONFIRMATION", "Quick! Make a decision!");
    return (
      <OverlayContainer remainingTime={2}>
        <p className="text-[var(--foreground)] mb-4">{interrupt.prompt}</p>
        <InterruptRouter interrupt={interrupt} {...mockFormProps} />
      </OverlayContainer>
    );
  },
};

/**
 * No timeout (infinite time)
 */
export const NoTimeout: Story = {
  render: () => (
    <OverlayContainer>
      <p className="text-[var(--foreground)] mb-4">{interrupts.freeText.prompt}</p>
      <InterruptRouter interrupt={interrupts.freeText} {...mockFormProps} />
    </OverlayContainer>
  ),
};

/**
 * Long prompt text
 */
export const LongPrompt: Story = {
  render: () => {
    const longInterrupt = createMockInterrupt(
      "CONFIRMATION",
      "The ancient prophecy speaks of this moment. The crystal before you pulses with an otherworldly light, and you can feel the weight of destiny pressing down upon you. The sage's warnings echo in your mind: 'Once touched, the crystal will bond with your soul, granting power beyond measure—but at what cost?' Your companions watch anxiously, their faces lit by the crystal's glow. The choice is yours alone. Do you reach out and touch the Crystal of Eternity?"
    );

    return (
      <OverlayContainer remainingTime={120}>
        <p className="text-[var(--foreground)] mb-4">{longInterrupt.prompt}</p>
        <InterruptRouter interrupt={longInterrupt} {...mockFormProps} />
      </OverlayContainer>
    );
  },
};
