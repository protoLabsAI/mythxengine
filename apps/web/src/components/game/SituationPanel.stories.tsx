import type { Meta, StoryObj } from "@storybook/react";
import { SituationPanel } from "./SituationPanel";
import type { CombatSnapshot } from "@rpg-mcp/types";

const meta: Meta<typeof SituationPanel> = {
  title: "Game/SituationPanel",
  component: SituationPanel,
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
type Story = StoryObj<typeof SituationPanel>;

const activeCombat: CombatSnapshot = {
  active: true,
  round: 2,
  currentTurnId: "p1",
  combatants: [
    { id: "p1", name: "Thorne Ashwood", hp: 22, maxHp: 30, initiative: 18, isEnemy: false },
    { id: "e1", name: "Orc Berserker", hp: 15, maxHp: 28, initiative: 10, isEnemy: true },
  ],
};

const clocks = [
  { id: "c1", name: "Reinforcements", segments: 6, filled: 4, type: "countdown" as const },
  { id: "c2", name: "Escape Route", segments: 4, filled: 1, type: "progress" as const },
];

export const FullSituation: Story = {
  args: {
    combat: activeCombat,
    clocks,
    sceneSummary: "The party is ambushed in a narrow canyon by an orc war band.",
    location: "Thornback Canyon",
  },
};

export const NoCombat: Story = {
  args: {
    clocks,
    sceneSummary: "The party arrives at the village tavern, seeking information about the missing caravan.",
    location: "The Rusty Anchor Tavern",
  },
};

export const CombatOnly: Story = {
  args: {
    combat: activeCombat,
    location: "Darkwood Clearing",
  },
};

export const ClocksOnly: Story = {
  args: {
    clocks,
    location: "The Old Watchtower",
  },
};

export const EmptyState: Story = {
  args: {
    location: "Unknown",
  },
};

export const Compact: Story = {
  args: {
    combat: activeCombat,
    clocks,
    location: "Thornback Canyon",
    variant: "compact",
  },
};
