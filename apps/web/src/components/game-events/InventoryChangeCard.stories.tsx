import type { Meta, StoryObj } from "@storybook/react";
import { InventoryChangeCard } from "./InventoryChangeCard";

const meta: Meta<typeof InventoryChangeCard> = {
  title: "Game Events/InventoryChangeCard",
  component: InventoryChangeCard,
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
type Story = StoryObj<typeof InventoryChangeCard>;

export const ItemAcquired: Story = {
  args: {
    characterName: "Thorne Ashwood",
    itemName: "Healing Potion",
    acquired: true,
    quantity: 1,
    currentGold: 45,
    status: "complete",
  },
};

export const ItemPurchased: Story = {
  args: {
    characterName: "Lyra Moonwhisper",
    itemName: "Scroll of Fireball",
    acquired: true,
    quantity: 1,
    goldChange: -50,
    currentGold: 120,
    status: "complete",
  },
};

export const ItemSold: Story = {
  args: {
    characterName: "Grimjaw",
    itemName: "Rusty Sword",
    acquired: false,
    quantity: 1,
    goldChange: 5,
    currentGold: 30,
    status: "complete",
  },
};

export const MultipleItems: Story = {
  args: {
    characterName: "Pip Fumblefingers",
    itemName: "Throwing Daggers",
    acquired: true,
    quantity: 5,
    goldChange: -15,
    currentGold: 85,
    status: "complete",
  },
};

export const ItemLost: Story = {
  args: {
    characterName: "Sera Brightblade",
    itemName: "Wooden Shield",
    acquired: false,
    quantity: 1,
    currentGold: 60,
    status: "complete",
  },
};

export const GoldOnly: Story = {
  args: {
    characterName: "Thorne Ashwood",
    itemName: "Gold Coins",
    acquired: true,
    quantity: 50,
    goldChange: 50,
    currentGold: 195,
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    characterName: "Thorne Ashwood",
    itemName: "",
    acquired: true,
    quantity: 0,
    currentGold: 0,
    status: "executing",
  },
};
