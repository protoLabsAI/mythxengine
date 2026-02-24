import type { Meta, StoryObj } from "@storybook/react";
import { CharacterUpdateCard } from "./CharacterUpdateCard";

const meta: Meta<typeof CharacterUpdateCard> = {
  title: "Game Events/CharacterUpdateCard",
  component: CharacterUpdateCard,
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
type Story = StoryObj<typeof CharacterUpdateCard>;

export const HPChange: Story = {
  args: {
    characterName: "Thorne Ashwood",
    changes: ["Took 8 damage from Goblin attack"],
    hpChange: -8,
    currentHp: 22,
    maxHp: 30,
    status: "complete",
  },
};

export const Healing: Story = {
  args: {
    characterName: "Lyra Moonwhisper",
    changes: ["Healed by Cure Wounds"],
    hpChange: 12,
    currentHp: 28,
    maxHp: 28,
    status: "complete",
  },
};

export const ConditionAdded: Story = {
  args: {
    characterName: "Grimjaw",
    changes: ["Poisoned by spider bite"],
    conditionsAdded: ["poisoned", "weakened"],
    currentHp: 35,
    maxHp: 40,
    status: "complete",
  },
};

export const ConditionRemoved: Story = {
  args: {
    characterName: "Sera Brightblade",
    changes: ["Rested and recovered"],
    conditionsRemoved: ["exhausted", "frightened"],
    currentHp: 25,
    maxHp: 25,
    status: "complete",
  },
};

export const ItemsGained: Story = {
  args: {
    characterName: "Pip Fumblefingers",
    changes: ["Looted goblin cache"],
    itemsAdded: ["Healing Potion", "Rusty Key", "10 Gold"],
    currentHp: 18,
    maxHp: 18,
    status: "complete",
  },
};

export const ComplexUpdate: Story = {
  args: {
    characterName: "Thorne Ashwood",
    changes: ["Survived the explosion", "Shield absorbed some damage"],
    hpChange: -15,
    currentHp: 7,
    maxHp: 30,
    conditionsAdded: ["deafened"],
    conditionsRemoved: ["inspired"],
    itemsRemoved: ["Wooden Shield"],
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    characterName: "Thorne Ashwood",
    changes: [],
    currentHp: 30,
    maxHp: 30,
    status: "executing",
  },
};
