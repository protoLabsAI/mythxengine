import type { Meta, StoryObj } from "@storybook/react";
import { ClockDisplay, ClockList } from "./ClockDisplay";

const meta: Meta<typeof ClockDisplay> = {
  title: "Game/ClockDisplay",
  component: ClockDisplay,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ClockDisplay>;

const baseClock = {
  id: "clock-1",
  name: "Reinforcements Arrive",
  segments: 6,
  filled: 3,
  type: "countdown" as const,
};

export const Countdown: Story = {
  args: {
    clock: baseClock,
  },
};

export const Progress: Story = {
  args: {
    clock: {
      ...baseClock,
      name: "Prison Break",
      type: "progress",
      filled: 4,
    },
  },
};

export const Empty: Story = {
  args: {
    clock: {
      ...baseClock,
      filled: 0,
    },
  },
};

export const AlmostComplete: Story = {
  args: {
    clock: {
      ...baseClock,
      filled: 5,
    },
  },
};

export const Complete: Story = {
  args: {
    clock: {
      ...baseClock,
      name: "The Dragon Awakens",
      filled: 6,
    },
  },
};

export const CompactVariant: Story = {
  args: {
    clock: baseClock,
    variant: "compact",
  },
};

export const PieVariant: Story = {
  args: {
    clock: baseClock,
    variant: "pie",
  },
};

export const FourSegments: Story = {
  args: {
    clock: {
      ...baseClock,
      name: "Suspicion",
      segments: 4,
      filled: 2,
    },
  },
};

export const EightSegments: Story = {
  args: {
    clock: {
      ...baseClock,
      name: "Ritual Completion",
      segments: 8,
      filled: 5,
    },
  },
};

export const MultipleClocks: StoryObj<typeof ClockList> = {
  render: (args) => <ClockList {...args} />,
  args: {
    clocks: [
      { id: "c1", name: "Reinforcements", segments: 6, filled: 3, type: "countdown" },
      { id: "c2", name: "Prison Break", segments: 4, filled: 2, type: "progress" },
      { id: "c3", name: "Ritual", segments: 8, filled: 7, type: "countdown" },
    ],
    variant: "compact",
  },
};
