import type { Meta, StoryObj } from "@storybook/react";
import { AttackResultCard } from "@/components/game-events/AttackResultCard";

const meta: Meta<typeof AttackResultCard> = {
  title: "4 Game/Events/AttackResultCard",
  component: AttackResultCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof AttackResultCard>;

export const Hit: Story = {
  args: {
    attackerName: "Theron the Bold",
    defenderName: "Goblin Scout",
    hit: true,
    damage: 12,
    outcome: "success",
    defenderHp: 8,
    defenderMaxHp: 20,
  },
};

export const CriticalHit: Story = {
  args: {
    attackerName: "Elara the Swift",
    defenderName: "Orc Warlord",
    hit: true,
    damage: 24,
    outcome: "critical_success",
    defenderHp: 61,
    defenderMaxHp: 100,
  },
};

export const Miss: Story = {
  args: {
    attackerName: "Goblin Archer",
    defenderName: "Grimrok the Wise",
    hit: false,
    damage: 0,
    outcome: "failure",
    defenderHp: 60,
    defenderMaxHp: 60,
  },
};

export const Partial: Story = {
  args: {
    attackerName: "Theron the Bold",
    defenderName: "Orc Shaman",
    hit: true,
    damage: 6,
    outcome: "partial",
    defenderHp: 34,
    defenderMaxHp: 50,
  },
};

export const Defeated: Story = {
  args: {
    attackerName: "Elara the Swift",
    defenderName: "Goblin Grunt",
    hit: true,
    damage: 15,
    outcome: "critical_success",
    defenderHp: 0,
    defenderMaxHp: 20,
    defeated: true,
  },
};

export const WithConditions: Story = {
  args: {
    attackerName: "Orc Shaman",
    defenderName: "Theron the Bold",
    hit: true,
    damage: 8,
    outcome: "success",
    defenderHp: 67,
    defenderMaxHp: 100,
    conditionsApplied: ["poisoned", "slowed"],
  },
};
