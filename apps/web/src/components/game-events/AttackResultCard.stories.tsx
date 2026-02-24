import type { Meta, StoryObj } from "@storybook/react";
import { AttackResultCard } from "./AttackResultCard";

const meta: Meta<typeof AttackResultCard> = {
  title: "Game Events/AttackResultCard",
  component: AttackResultCard,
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
type Story = StoryObj<typeof AttackResultCard>;

export const Hit: Story = {
  args: {
    attackerName: "Thorne Ashwood",
    defenderName: "Goblin Skirmisher",
    hit: true,
    damage: 8,
    outcome: "success",
    defenderHp: 4,
    defenderMaxHp: 12,
    status: "complete",
  },
};

export const CriticalHit: Story = {
  args: {
    attackerName: "Sera Brightblade",
    defenderName: "Dire Wolf",
    hit: true,
    damage: 16,
    outcome: "critical_success",
    defenderHp: 10,
    defenderMaxHp: 30,
    conditionsApplied: ["stunned"],
    status: "complete",
  },
};

export const Miss: Story = {
  args: {
    attackerName: "Grimjaw",
    defenderName: "Dark Knight",
    hit: false,
    damage: 0,
    outcome: "failure",
    defenderHp: 45,
    defenderMaxHp: 45,
    status: "complete",
  },
};

export const Defeated: Story = {
  args: {
    attackerName: "Lyra Moonwhisper",
    defenderName: "Skeleton Warrior",
    hit: true,
    damage: 12,
    outcome: "success",
    defenderHp: 0,
    defenderMaxHp: 15,
    defeated: true,
    status: "complete",
  },
};

export const WithConditions: Story = {
  args: {
    attackerName: "Thorne Ashwood",
    defenderName: "Orc Berserker",
    hit: true,
    damage: 10,
    outcome: "partial",
    defenderHp: 18,
    defenderMaxHp: 28,
    conditionsApplied: ["bleeding", "slowed"],
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    attackerName: "Thorne Ashwood",
    defenderName: "Goblin Skirmisher",
    hit: false,
    damage: 0,
    outcome: "success",
    defenderHp: 12,
    defenderMaxHp: 12,
    status: "executing",
  },
};
