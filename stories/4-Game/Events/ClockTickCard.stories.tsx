import type { Meta, StoryObj } from "@storybook/react";
import { ClockTickCard } from "@/components/game-events/ClockTickCard";

const meta: Meta<typeof ClockTickCard> = {
  title: "4 Game/Events/ClockTickCard",
  component: ClockTickCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof ClockTickCard>;

export const CountdownTick: Story = {
  args: {
    clockName: "Ritual Countdown",
    previousFilled: 4,
    newFilled: 5,
    totalSegments: 8,
    type: "countdown",
    reason: "Failed stealth check alerted the cultists",
  },
};

export const ProgressTick: Story = {
  args: {
    clockName: "Gather Evidence",
    previousFilled: 3,
    newFilled: 4,
    totalSegments: 6,
    type: "progress",
    reason: "Found incriminating documents in the study",
  },
};

export const ClockCompleted: Story = {
  args: {
    clockName: "Guards Alert",
    previousFilled: 3,
    newFilled: 4,
    totalSegments: 4,
    type: "countdown",
    reason: "The alarm bell rang",
    completed: true,
    triggerEffect: "All guards converge on the party's location",
  },
};

export const ProgressCompleted: Story = {
  args: {
    clockName: "Build Trust with Merchant",
    previousFilled: 5,
    newFilled: 6,
    totalSegments: 6,
    type: "progress",
    reason: "Completed the merchant's final task",
    completed: true,
    triggerEffect: "Merchant offers rare items at discount",
  },
};

export const EarlyTick: Story = {
  args: {
    clockName: "Dragon Awakens",
    previousFilled: 0,
    newFilled: 1,
    totalSegments: 8,
    type: "countdown",
    reason: "Tremors shake the mountain",
  },
};
