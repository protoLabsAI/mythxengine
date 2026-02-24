import type { Meta, StoryObj } from "@storybook/react";
import { ClockTickCard } from "./ClockTickCard";

const meta: Meta<typeof ClockTickCard> = {
  title: "Game Events/ClockTickCard",
  component: ClockTickCard,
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
type Story = StoryObj<typeof ClockTickCard>;

export const EarlyProgress: Story = {
  args: {
    clockName: "Reinforcements Arrive",
    previousFilled: 1,
    newFilled: 2,
    totalSegments: 6,
    type: "countdown",
    reason: "Guards raised the alarm",
    status: "complete",
  },
};

export const MidProgress: Story = {
  args: {
    clockName: "Ritual Completion",
    previousFilled: 3,
    newFilled: 4,
    totalSegments: 8,
    type: "countdown",
    reason: "Another hour passes",
    status: "complete",
  },
};

export const NearComplete: Story = {
  args: {
    clockName: "Prison Break",
    previousFilled: 4,
    newFilled: 5,
    totalSegments: 6,
    type: "progress",
    reason: "Found the last key",
    status: "complete",
  },
};

export const ClockCompleted: Story = {
  args: {
    clockName: "The Dragon Awakens",
    previousFilled: 5,
    newFilled: 6,
    totalSegments: 6,
    type: "countdown",
    reason: "The final seal breaks",
    completed: true,
    triggerEffect: "The dragon stirs in its lair, shaking the mountain",
    status: "complete",
  },
};

export const FourSegmentClock: Story = {
  args: {
    clockName: "Suspicion Level",
    previousFilled: 1,
    newFilled: 2,
    totalSegments: 4,
    type: "countdown",
    reason: "Failed a Deception check",
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    clockName: "Reinforcements Arrive",
    previousFilled: 0,
    newFilled: 0,
    totalSegments: 6,
    type: "countdown",
    reason: "",
    status: "executing",
  },
};
