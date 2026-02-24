import type { Meta, StoryObj } from "@storybook/react";
import { DiceRollCard } from "./DiceRollCard";

const meta: Meta<typeof DiceRollCard> = {
  title: "Game Events/DiceRollCard",
  component: DiceRollCard,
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
type Story = StoryObj<typeof DiceRollCard>;

export const SingleDie: Story = {
  args: {
    expression: "1d20",
    rolls: [17],
    total: 17,
    status: "complete",
  },
};

export const MultipleDice: Story = {
  args: {
    expression: "2d6+3",
    rolls: [4, 5],
    total: 12,
    status: "complete",
  },
};

export const CriticalRoll: Story = {
  args: {
    expression: "1d20",
    rolls: [20],
    total: 20,
    critical: true,
    status: "complete",
  },
};

export const LargeDicePool: Story = {
  args: {
    expression: "4d6",
    rolls: [6, 3, 5, 1],
    total: 15,
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    expression: "1d20",
    rolls: [],
    total: 0,
    status: "executing",
  },
};
