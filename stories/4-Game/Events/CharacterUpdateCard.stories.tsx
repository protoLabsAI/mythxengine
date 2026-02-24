import type { Meta, StoryObj } from "@storybook/react";
import { CharacterUpdateCard } from "@/components/game-events/CharacterUpdateCard";

const meta: Meta<typeof CharacterUpdateCard> = {
  title: "4 Game/Events/CharacterUpdateCard",
  component: CharacterUpdateCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof CharacterUpdateCard>;

export const DamageTaken: Story = {
  args: {
    characterName: "Theron the Bold",
    changes: ["Took 12 damage from Goblin Chief's attack"],
    hpChange: -12,
    currentHp: 63,
    maxHp: 100,
  },
};

export const Healed: Story = {
  args: {
    characterName: "Elara the Swift",
    changes: ["Healed by Cure Wounds"],
    hpChange: 15,
    currentHp: 60,
    maxHp: 80,
  },
};

export const ConditionAdded: Story = {
  args: {
    characterName: "Grimrok the Wise",
    changes: ["Poisoned by toxic spores"],
    conditionsAdded: ["poisoned"],
    currentHp: 40,
    maxHp: 50,
  },
};

export const ConditionRemoved: Story = {
  args: {
    characterName: "Luna Shadowstep",
    changes: ["Curse lifted by dispel magic"],
    conditionsRemoved: ["cursed", "weakened"],
    currentHp: 55,
    maxHp: 70,
  },
};

export const ItemChanges: Story = {
  args: {
    characterName: "Theron the Bold",
    changes: ["Looted the Goblin Chief's hoard"],
    itemsAdded: ["Orcish War Helm", "Potion of Healing"],
    itemsRemoved: ["Broken Shield"],
  },
};

export const MultipleChanges: Story = {
  args: {
    characterName: "Elara the Swift",
    changes: [
      "Took 8 damage from poison",
      "Poison cured by antidote",
    ],
    hpChange: -8,
    currentHp: 37,
    maxHp: 80,
    conditionsAdded: ["weakened"],
    conditionsRemoved: ["poisoned"],
    itemsRemoved: ["Antidote"],
  },
};
