import type { Meta, StoryObj } from "@storybook/react";
import { CombatStatus, CombatStatusCompact } from "./CombatStatus";
import type { CombatSnapshot, CombatantSnapshot } from "@rpg-mcp/types";

const meta: Meta<typeof CombatStatus> = {
  title: "Game/CombatStatus",
  component: CombatStatus,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof CombatStatus>;

const combatants: CombatantSnapshot[] = [
  { id: "p1", name: "Thorne Ashwood", hp: 25, maxHp: 30, initiative: 18, isEnemy: false },
  { id: "p2", name: "Lyra Moonwhisper", hp: 14, maxHp: 22, initiative: 15, isEnemy: false },
  { id: "e1", name: "Goblin Warchief", hp: 20, maxHp: 28, initiative: 12, isEnemy: true },
  { id: "e2", name: "Goblin Skirmisher", hp: 0, maxHp: 12, initiative: 8, isEnemy: true },
];

const activeCombat: CombatSnapshot = {
  active: true,
  round: 3,
  currentTurnId: "p1",
  combatants,
};

export const ActiveCombat: Story = {
  args: { combat: activeCombat },
};

export const EnemyTurn: Story = {
  args: {
    combat: { ...activeCombat, currentTurnId: "e1" },
  },
};

export const RoundOne: Story = {
  args: {
    combat: { ...activeCombat, round: 1 },
  },
};

export const WithSelection: Story = {
  args: {
    combat: activeCombat,
    selectedId: "e1",
  },
};

export const NoCombat: Story = {
  args: {
    combat: {
      active: false,
      round: 0,
      currentTurnId: null,
      combatants: [],
    },
  },
};

export const Compact: StoryObj<typeof CombatStatusCompact> = {
  render: (args) => <CombatStatusCompact {...args} />,
  args: { combat: activeCombat },
};
