import type { Meta, StoryObj } from "@storybook/react";
import { CharacterCard, CharacterCardList } from "./CharacterCard";
import type { CharacterSnapshot } from "@rpg-mcp/types";

const meta: Meta<typeof CharacterCard> = {
  title: "Game/CharacterCard",
  component: CharacterCard,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof CharacterCard>;

const healthyCharacter: CharacterSnapshot = {
  id: "char-1",
  name: "Thorne Ashwood",
  hp: 28,
  maxHp: 30,
  conditions: [],
  isPlayer: true,
  stress: { current: 2, max: 9 },
  inventory: { gold: 50, items: [], equipped: {} },
};

const injuredCharacter: CharacterSnapshot = {
  id: "char-2",
  name: "Lyra Moonwhisper",
  hp: 8,
  maxHp: 22,
  conditions: [
    { name: "poisoned", duration: 3 },
    { name: "exhausted" },
  ],
  isPlayer: true,
  stress: { current: 6, max: 9 },
  inventory: { gold: 30, items: [], equipped: {} },
};

const npcCharacter: CharacterSnapshot = {
  id: "npc-1",
  name: "Goblin Skirmisher",
  hp: 7,
  maxHp: 12,
  conditions: [],
  isPlayer: false,
  inventory: { gold: 5, items: [], equipped: {} },
};

const deadCharacter: CharacterSnapshot = {
  id: "char-3",
  name: "Grimjaw",
  hp: 0,
  maxHp: 40,
  conditions: ["unconscious"],
  isPlayer: true,
  inventory: { gold: 0, items: [], equipped: {} },
};

export const HealthyPlayer: Story = {
  args: { character: healthyCharacter },
};

export const InjuredWithConditions: Story = {
  args: { character: injuredCharacter },
};

export const NPC: Story = {
  args: { character: npcCharacter },
};

export const Dead: Story = {
  args: { character: deadCharacter },
};

export const CurrentTurn: Story = {
  args: {
    character: healthyCharacter,
    isCurrentTurn: true,
  },
};

export const Selected: Story = {
  args: {
    character: healthyCharacter,
    isSelected: true,
  },
};

export const WithStress: Story = {
  args: {
    character: injuredCharacter,
    showStress: true,
  },
};

export const CompactVariant: Story = {
  args: {
    character: injuredCharacter,
    variant: "compact",
    showStress: true,
  },
};

export const MiniVariant: Story = {
  args: {
    character: healthyCharacter,
    variant: "mini",
  },
};

export const PartyList: StoryObj<typeof CharacterCardList> = {
  render: (args) => <CharacterCardList {...args} />,
  args: {
    characters: [healthyCharacter, injuredCharacter, npcCharacter, deadCharacter],
    currentTurnId: "char-1",
    selectedId: "char-2",
    showStress: true,
  },
};

export const CompactPartyList: StoryObj<typeof CharacterCardList> = {
  render: (args) => <CharacterCardList {...args} />,
  args: {
    characters: [healthyCharacter, injuredCharacter, npcCharacter],
    variant: "compact",
    showStress: true,
  },
};
