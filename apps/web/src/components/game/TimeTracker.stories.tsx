import type { Meta, StoryObj } from "@storybook/react";
import { TimeTracker, TimeTrackerInline } from "./TimeTracker";

const meta: Meta<typeof TimeTracker> = {
  title: "Game/TimeTracker",
  component: TimeTracker,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof TimeTracker>;

const baseTime = {
  day: 3,
  hour: 14,
  minute: 30,
  totalMinutes: 3870,
};

export const Afternoon: Story = {
  args: {
    time: baseTime,
  },
};

export const Dawn: Story = {
  args: {
    time: { day: 5, hour: 5, minute: 45, totalMinutes: 6345 },
  },
};

export const Morning: Story = {
  args: {
    time: { day: 1, hour: 9, minute: 0, totalMinutes: 540 },
  },
};

export const Midday: Story = {
  args: {
    time: { day: 2, hour: 12, minute: 15, totalMinutes: 1935 },
  },
};

export const Dusk: Story = {
  args: {
    time: { day: 4, hour: 18, minute: 30, totalMinutes: 5310 },
  },
};

export const Evening: Story = {
  args: {
    time: { day: 7, hour: 21, minute: 0, totalMinutes: 9900 },
  },
};

export const Night: Story = {
  args: {
    time: { day: 10, hour: 2, minute: 0, totalMinutes: 13080 },
  },
};

export const Compact: Story = {
  args: {
    time: baseTime,
    variant: "compact",
  },
};

export const Detailed: Story = {
  args: {
    time: baseTime,
    variant: "detailed",
  },
};

export const Inline: StoryObj<typeof TimeTrackerInline> = {
  render: (args) => (
    <p style={{ color: "white" }}>
      The party rests until <TimeTrackerInline {...args} />.
    </p>
  ),
  args: {
    time: { day: 4, hour: 6, minute: 0, totalMinutes: 4680 },
  },
};
