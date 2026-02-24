import type { Meta, StoryObj } from "@storybook/react";
import { StressChangeCard } from "./StressChangeCard";

const meta: Meta<typeof StressChangeCard> = {
  title: "Game Events/StressChangeCard",
  component: StressChangeCard,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 400 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof StressChangeCard>;

export const StressGained: Story = {
  args: {
    characterName: "Thorne Ashwood",
    previousStress: 3,
    newStress: 5,
    maxStress: 9,
    reason: "Pushed a failed Athletics roll",
    status: "complete",
  },
};

export const StressRecovered: Story = {
  args: {
    characterName: "Lyra Moonwhisper",
    previousStress: 6,
    newStress: 4,
    maxStress: 9,
    reason: "Short rest at the tavern",
    status: "complete",
  },
};

export const HighStress: Story = {
  args: {
    characterName: "Grimjaw",
    previousStress: 7,
    newStress: 8,
    maxStress: 9,
    reason: "Resisted a deadly consequence",
    status: "complete",
  },
};

export const TraumaTriggered: Story = {
  args: {
    characterName: "Sera Brightblade",
    previousStress: 8,
    newStress: 10,
    maxStress: 9,
    reason: "Flashback to prepare defenses",
    traumaTriggered: true,
    traumaType: "haunted",
    status: "complete",
  },
};

export const FullRecovery: Story = {
  args: {
    characterName: "Pip Fumblefingers",
    previousStress: 5,
    newStress: 0,
    maxStress: 9,
    reason: "Long rest at a safe haven",
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    characterName: "Thorne Ashwood",
    previousStress: 3,
    newStress: 3,
    maxStress: 9,
    reason: "",
    status: "executing",
  },
};
