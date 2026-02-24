import type { Meta, StoryObj } from "@storybook/react";
import { CharacterDetailPanel } from "./CharacterDetailPanel";
import type { CharacterSnapshot } from "@rpg-mcp/types";

const meta: Meta<typeof CharacterDetailPanel> = {
  title: "Game/CharacterDetailPanel",
  component: CharacterDetailPanel,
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
type Story = StoryObj<typeof CharacterDetailPanel>;

const healthyCharacter: CharacterSnapshot = {
  id: "char-1",
  name: "Thorne Ashwood",
  hp: 28,
  maxHp: 30,
  conditions: [],
  isPlayer: true,
  stress: { current: 2, max: 9 },
  inventory: { gold: 75, items: [], equipped: {} },
};

const injuredCharacter: CharacterSnapshot = {
  id: "char-2",
  name: "Lyra Moonwhisper",
  hp: 6,
  maxHp: 22,
  conditions: [
    { name: "poisoned", duration: 3 },
    { name: "exhausted" },
    { name: "frightened", duration: 1 },
  ],
  isPlayer: true,
  stress: { current: 7, max: 9 },
  inventory: { gold: 30, items: [], equipped: {} },
};

export const Healthy: Story = {
  args: { character: healthyCharacter },
};

export const InjuredWithConditions: Story = {
  args: { character: injuredCharacter },
};

export const WithStress: Story = {
  args: {
    character: injuredCharacter,
    showStress: true,
  },
};

export const MyTurn: Story = {
  args: {
    character: healthyCharacter,
    isMyTurn: true,
    showStress: true,
  },
};

export const Compact: Story = {
  args: {
    character: injuredCharacter,
    variant: "compact",
    showStress: true,
  },
};
