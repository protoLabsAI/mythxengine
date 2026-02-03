import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { WizardProgress } from "../../apps/web/src/components/solo-wizard/WizardProgress";
import { initialWizardState, type WizardState } from "../../apps/web/src/components/solo-wizard/types";

/**
 * WizardProgress shows the current step in the solo wizard flow.
 * Completed steps show a checkmark, current step is highlighted, and future steps are muted.
 */
const meta: Meta<typeof WizardProgress> = {
  title: "SoloWizard/WizardProgress",
  component: WizardProgress,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ padding: "24px", minWidth: "600px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof WizardProgress>;

/**
 * Step 1 - World Selection (initial state)
 */
export const Step1_WorldSelection: Story = {
  args: {
    state: initialWizardState,
    onStepClick: (step) => console.log("Clicked step:", step),
  },
};

/**
 * Step 2 - Archetype Selection (after world selected)
 */
export const Step2_ArchetypeSelection: Story = {
  args: {
    state: {
      ...initialWizardState,
      step: 2,
      worldId: "world-123",
      worldName: "Dark Fantasy",
    },
    onStepClick: (step) => console.log("Clicked step:", step),
  },
};

/**
 * Step 3 - Character Name (after archetype selected)
 */
export const Step3_CharacterName: Story = {
  args: {
    state: {
      ...initialWizardState,
      step: 3,
      worldId: "world-123",
      worldName: "Dark Fantasy",
      archetypeId: "archetype-warrior",
      archetypeName: "Warrior",
    },
    onStepClick: (step) => console.log("Clicked step:", step),
  },
};

/**
 * Step 4 - Party Configuration (after name entered)
 */
export const Step4_PartyConfig: Story = {
  args: {
    state: {
      ...initialWizardState,
      step: 4,
      worldId: "world-123",
      worldName: "Dark Fantasy",
      archetypeId: "archetype-warrior",
      archetypeName: "Warrior",
      characterName: "Aldric",
    },
    onStepClick: (step) => console.log("Clicked step:", step),
  },
};

/**
 * All steps completed
 */
export const Completed: Story = {
  args: {
    state: {
      ...initialWizardState,
      step: 4,
      worldId: "world-123",
      worldName: "Dark Fantasy",
      archetypeId: "archetype-warrior",
      archetypeName: "Warrior",
      characterName: "Aldric",
      aiParty: { enabled: true, members: [{ archetypeId: "mage", archetypeName: "Mage" }] },
    },
    onStepClick: (step) => console.log("Clicked step:", step),
  },
};

/**
 * Interactive - Click to navigate between steps
 */
export const Interactive: Story = {
  render: () => {
    const [state, setState] = React.useState<WizardState>({
      ...initialWizardState,
      step: 2,
      worldId: "world-123",
      worldName: "Dark Fantasy",
    });

    return (
      <div>
        <WizardProgress
          state={state}
          onStepClick={(step) => {
            console.log("Navigate to step:", step);
            setState((prev) => ({ ...prev, step }));
          }}
        />
        <p
          style={{
            marginTop: "24px",
            textAlign: "center",
            fontFamily: "var(--font-pixel)",
            fontSize: "10px",
            color: "var(--foreground-muted)",
          }}
        >
          Current step: {state.step} (click Step 1 to go back)
        </p>
      </div>
    );
  },
};
