import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ShopStage } from "@/components/stage/ShopStage";
import { ScreenFrame } from "@/components/layouts/ScreenFrame";
import type { ShopContent, ShopItemDisplay, PlayerInventoryItem } from "@/components/stage/types";

const meta: Meta<typeof ShopStage> = {
  title: "7 Screens/ShopScreen",
  component: ShopStage,
  parameters: {
    layout: "fullscreen",
    backgrounds: { default: "dark" },
  },
  decorators: [
    (Story) => (
      <ScreenFrame className="h-screen">
        <Story />
      </ScreenFrame>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ShopStage>;

const mockItems: ShopItemDisplay[] = [
  {
    itemId: "i1",
    name: "Potion of Healing",
    description: "Restores 2d4+2 hit points",
    price: 50,
    quantity: 5,
    category: "potion",
    rarity: "common",
  },
  {
    itemId: "i2",
    name: "Silver Longsword",
    description: "A finely crafted blade effective against undead",
    price: 150,
    quantity: 1,
    category: "weapon",
    rarity: "uncommon",
  },
  {
    itemId: "i3",
    name: "Cloak of Shadows",
    description: "+2 to Stealth checks in dim light",
    price: 500,
    quantity: 1,
    category: "armor",
    rarity: "rare",
  },
  {
    itemId: "i4",
    name: "Scroll of Fireball",
    description: "Single-use arcane scroll. 8d6 fire damage.",
    price: 300,
    quantity: 2,
    category: "scroll",
    rarity: "rare",
  },
  {
    itemId: "i5",
    name: "Dragon Scale Shield",
    description: "Grants resistance to fire damage",
    price: 2500,
    quantity: 1,
    category: "armor",
    rarity: "legendary",
  },
];

const mockShop: ShopContent = {
  shopName: "The Gilded Anvil",
  shopkeeperName: "Brynn Ironforge",
  items: mockItems,
  playerGold: 750,
  flavor: "A stout dwarf polishes a gleaming blade behind the counter. Weapons and armor line the walls.",
};

export const Default: Story = {
  args: { content: mockShop },
};

export const PoorPlayer: Story = {
  args: {
    content: { ...mockShop, playerGold: 25 },
  },
};

export const RichPlayer: Story = {
  args: {
    content: { ...mockShop, playerGold: 10000 },
  },
};

export const EmptyShop: Story = {
  args: {
    content: {
      ...mockShop,
      items: [],
      flavor: "Shelves are bare. The shopkeeper shrugs apologetically.",
    },
  },
};

const mockInventory: PlayerInventoryItem[] = [
  {
    inventoryItemId: "inv-1",
    name: "Old Longsword",
    description: "A well-worn blade, nicked and dull",
    sellPrice: 15,
    quantity: 1,
    category: "weapon",
    rarity: "common",
    equipped: false,
  },
  {
    inventoryItemId: "inv-2",
    name: "Leather Armor",
    description: "Standard-issue leather armor",
    sellPrice: 5,
    quantity: 1,
    category: "armor",
    rarity: "common",
    equipped: true,
  },
  {
    inventoryItemId: "inv-3",
    name: "Healing Potion",
    description: "Restores 2d4+2 HP",
    sellPrice: 25,
    quantity: 3,
    category: "potion",
    rarity: "common",
    equipped: false,
  },
  {
    inventoryItemId: "inv-4",
    name: "Ruby Amulet",
    description: "A glimmering red gem set in gold filigree",
    sellPrice: 125,
    quantity: 1,
    category: "accessory",
    rarity: "rare",
    equipped: false,
  },
];

export const WithSellTab: Story = {
  args: {
    content: {
      ...mockShop,
      playerInventory: mockInventory,
    },
  },
};

export const SellOnlyInventory: Story = {
  args: {
    content: {
      ...mockShop,
      items: [],
      playerInventory: mockInventory,
      flavor: "The shopkeeper eyes your pack. 'Got anything interesting to sell?'",
    },
  },
};
