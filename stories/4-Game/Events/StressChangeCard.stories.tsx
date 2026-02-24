import type { Meta, StoryObj } from "@storybook/react";
import { StressChangeCard } from "@/components/game-events/StressChangeCard";

const meta: Meta<typeof StressChangeCard> = {
  title: "4 Game/Events/StressChangeCard",
  component: StressChangeCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof StressChangeCard>;

export const StressGain: Story = {
  args: {
    characterName: "Elara the Swift",
    previousStress: 3,
    newStress: 5,
    maxStress: 9,
    reason: "Pushed a failed Stealth roll",
  },
};

export const StressRecovery: Story = {
  args: {
    characterName: "Theron the Bold",
    previousStress: 6,
    newStress: 4,
    maxStress: 9,
    reason: "Short rest recovery",
  },
};

export const TraumaTriggered: Story = {
  args: {
    characterName: "Grimrok the Wise",
    previousStress: 8,
    newStress: 10,
    maxStress: 9,
    reason: "Resisted a lethal consequence",
    traumaTriggered: true,
    traumaType: "Paranoid",
  },
};

export const MinorGain: Story = {
  args: {
    characterName: "Luna Shadowstep",
    previousStress: 0,
    newStress: 1,
    maxStress: 9,
    reason: "Flashback preparation",
  },
};

export const FullRecovery: Story = {
  args: {
    characterName: "Theron the Bold",
    previousStress: 7,
    newStress: 0,
    maxStress: 9,
    reason: "Long rest - full recovery",
  },
};
