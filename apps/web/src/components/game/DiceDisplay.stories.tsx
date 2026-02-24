import type { Meta, StoryObj } from "@storybook/react";
import { DiceDisplay, DiceRollInline } from "./DiceDisplay";

const meta: Meta<typeof DiceDisplay> = {
  title: "Game/DiceDisplay",
  component: DiceDisplay,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof DiceDisplay>;

export const SingleD20: Story = {
  args: {
    expression: "1d20",
    rolls: [17],
    total: 17,
  },
};

export const TwoDSix: Story = {
  args: {
    expression: "2d6+3",
    rolls: [4, 5],
    total: 12,
  },
};

export const CriticalSuccess: Story = {
  args: {
    expression: "1d20",
    rolls: [20],
    total: 20,
    critical: "success",
  },
};

export const CriticalFailure: Story = {
  args: {
    expression: "1d20",
    rolls: [1],
    total: 1,
    critical: "failure",
  },
};

export const SuccessRoll: Story = {
  args: {
    expression: "1d20+5",
    rolls: [14],
    total: 19,
    success: true,
  },
};

export const FailedRoll: Story = {
  args: {
    expression: "1d20+2",
    rolls: [3],
    total: 5,
    success: false,
  },
};

export const LargeDicePool: Story = {
  args: {
    expression: "4d6",
    rolls: [6, 3, 5, 2],
    total: 16,
  },
};

export const Compact: Story = {
  args: {
    expression: "2d6+3",
    rolls: [4, 5],
    total: 12,
    variant: "compact",
  },
};

export const Large: Story = {
  args: {
    expression: "1d20",
    rolls: [17],
    total: 17,
    variant: "large",
  },
};

export const Animated: Story = {
  args: {
    expression: "2d6+3",
    rolls: [4, 5],
    total: 12,
    animate: true,
  },
};

export const Inline: StoryObj<typeof DiceRollInline> = {
  render: (args) => (
    <p style={{ color: "white" }}>
      Thorne rolled <DiceRollInline {...args} /> for Athletics.
    </p>
  ),
  args: {
    expression: "1d20+5",
    total: 18,
  },
};
