import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { DeadlineTracker } from "@/components/game/DeadlineTracker";
import type { DeadlineSnapshot } from "@mythxengine/types";

const deadline = (name: string, minutesRemaining: number, description = ""): DeadlineSnapshot => ({
  id: name.toLowerCase().replace(/\s+/g, "-"),
  name,
  description,
  minutesRemaining,
  warnOnApproach: true,
});

const meta: Meta<typeof DeadlineTracker> = {
  title: "4 Game/Display/DeadlineTracker",
  component: DeadlineTracker,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div className="p-8 bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof DeadlineTracker>;

export const SingleFar: Story = {
  name: "Single — far out (3h)",
  args: { deadlines: [deadline("Gates close", 180, "City gates lock at sundown.")] },
};

export const SingleApproaching: Story = {
  name: "Single — approaching (45m, warn)",
  args: { deadlines: [deadline("Gates close", 45, "City gates lock at sundown.")] },
};

export const SingleImminent: Story = {
  name: "Single — imminent (10m)",
  args: { deadlines: [deadline("Patrol arrives", 10)] },
};

export const SingleExpired: Story = {
  name: "Single — expired",
  args: { deadlines: [deadline("Gates close", -5)] },
};

export const Multiple: Story = {
  name: "Multiple (mixed urgency)",
  args: {
    deadlines: [
      deadline("Gates close", 180),
      deadline("Patrol returns", 30),
      deadline("Storm hits", 360),
    ],
  },
};

export const Empty: Story = {
  name: "Empty (renders nothing)",
  args: { deadlines: [] },
};

// Sort verification — even out-of-order input should render closest-first
export const SortByUrgency: Story = {
  name: "Sort by urgency (closest first)",
  args: {
    deadlines: [
      deadline("Storm hits", 360),
      deadline("Gates close", 30),
      deadline("Patrol returns", 110),
    ],
  },
};
