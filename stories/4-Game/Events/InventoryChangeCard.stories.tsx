import type { Meta, StoryObj } from "@storybook/react";
import { InventoryChangeCard } from "@/components/game-events/InventoryChangeCard";

const meta: Meta<typeof InventoryChangeCard> = {
  title: "4 Game/Events/InventoryChangeCard",
  component: InventoryChangeCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof InventoryChangeCard>;

export const ItemBought: Story = {
  args: {
    characterName: "Elara the Swift",
    itemName: "Potion of Healing",
    acquired: true,
    quantity: 1,
    goldChange: 50,
    currentGold: 700,
  },
};

export const ItemSold: Story = {
  args: {
    characterName: "Theron the Bold",
    itemName: "Old Longsword",
    acquired: false,
    quantity: 1,
    goldChange: 15,
    currentGold: 765,
  },
};

export const BulkPurchase: Story = {
  args: {
    characterName: "Elara the Swift",
    itemName: "Arrows",
    acquired: true,
    quantity: 20,
    goldChange: 10,
    currentGold: 740,
  },
};

export const NoGoldChange: Story = {
  args: {
    characterName: "Grimrok the Wise",
    itemName: "Ancient Tome",
    acquired: true,
    quantity: 1,
  },
};

export const Loading: Story = {
  args: {
    characterName: "Elara the Swift",
    itemName: "Potion of Healing",
    acquired: true,
    quantity: 1,
    status: "executing",
  },
};
