import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { CharacterNameStep } from "../../apps/web/src/components/solo-wizard/CharacterNameStep";

/**
 * CharacterNameStep allows players to name their character with suggestions and context display.
 */
const meta: Meta<typeof CharacterNameStep> = {
  title: "SoloWizard/CharacterNameStep",
  component: CharacterNameStep,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ padding: "24px", minWidth: "480px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof CharacterNameStep>;

/**
 * Empty state - no name entered yet
 */
export const Empty: Story = {
  args: {
    characterName: "",
    onNameChange: (name) => console.log("Name changed:", name),
    worldName: "Dark Fantasy",
    archetypeName: "Warrior",
  },
};

/**
 * Filled state - valid name entered
 */
export const Filled: Story = {
  args: {
    characterName: "Aldric the Bold",
    onNameChange: (name) => console.log("Name changed:", name),
    worldName: "Dark Fantasy",
    archetypeName: "Warrior",
  },
};

/**
 * Error state - invalid name (too short)
 */
export const Error: Story = {
  render: () => {
    const [name, setName] = React.useState("A");
    const [blurred] = React.useState(true);

    return (
      <div>
        <CharacterNameStep
          characterName={name}
          onNameChange={setName}
          worldName="Dark Fantasy"
          archetypeName="Warrior"
        />
        {blurred && (
          <p style={{
            marginTop: "16px",
            textAlign: "center",
            fontFamily: "var(--font-pixel)",
            fontSize: "10px",
            color: "var(--foreground-muted)"
          }}>
            (Blur the input to see validation error)
          </p>
        )}
      </div>
    );
  },
};

/**
 * Without context - no world/archetype shown
 */
export const WithoutContext: Story = {
  args: {
    characterName: "",
    onNameChange: (name) => console.log("Name changed:", name),
    worldName: null,
    archetypeName: null,
  },
};

/**
 * Interactive - full flow with name entry
 */
export const Interactive: Story = {
  render: () => {
    const [name, setName] = React.useState("");

    return (
      <CharacterNameStep
        characterName={name}
        onNameChange={setName}
        worldName="Cyberpunk Neon"
        archetypeName="Street Samurai"
      />
    );
  },
};
