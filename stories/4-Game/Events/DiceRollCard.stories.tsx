import type { Meta, StoryObj } from "@storybook/react";
import { DiceRollCard } from "@/components/game-events/DiceRollCard";

const meta: Meta<typeof DiceRollCard> = {
  title: "4 Game/Events/DiceRollCard",
  component: DiceRollCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof DiceRollCard>;

export const Default: Story = {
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

export const MultiDice: Story = {
  args: {
    expression: "4d6",
    rolls: [6, 3, 5, 2],
    total: 16,
  },
};

export const SimpleRoll: Story = {
  args: {
    expression: "1d8+2",
    rolls: [6],
    total: 8,
  },
};
