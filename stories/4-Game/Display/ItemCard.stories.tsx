import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { ItemCard } from "@/components/inventory/ItemCard";
import type { Item, WeaponItem, ArmorItem, ConsumableItem } from "@mythxengine/types";

/**
 * Helper to create mock items
 */
const createWeapon = (
  id: string,
  name: string,
  description: string,
  rarity: Item["rarity"],
  damage: string,
  icon = "⚔️"
): WeaponItem => ({
  id,
  name,
  description,
  type: "weapon",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: rarity === "legendary" ? 1000 : rarity === "epic" ? 500 : 100,
  weight: 3,
  equipSlot: "mainHand",
  stats: [
    { stat: "STR", value: 2, type: "flat" },
    { stat: "Crit", value: 5, type: "percent" },
  ],
  damage,
  damageType: "physical",
  range: "melee",
  twoHanded: false,
});

const createArmor = (
  id: string,
  name: string,
  description: string,
  rarity: Item["rarity"],
  armorValue: number,
  icon = "🛡️"
): ArmorItem => ({
  id,
  name,
  description,
  type: "armor",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: rarity === "legendary" ? 800 : 200,
  weight: 15,
  equipSlot: "body",
  stats: [{ stat: "DEF", value: armorValue, type: "flat" }],
  armorValue,
});

const createConsumable = (
  id: string,
  name: string,
  description: string,
  rarity: Item["rarity"],
  healAmount: number,
  quantity: number,
  icon = "🧪"
): ConsumableItem => ({
  id,
  name,
  description,
  type: "consumable",
  rarity,
  icon,
  quantity,
  stackable: true,
  maxStack: 99,
  value: 25,
  weight: 0.1,
  uses: quantity,
  maxUses: quantity,
  healAmount,
});

// Sample items
const ironSword = createWeapon(
  "sword-1",
  "Iron Sword",
  "A sturdy blade forged by the village blacksmith. Nothing fancy, but reliable.",
  "common",
  "1d8+2"
);

const flamebrand = createWeapon(
  "sword-2",
  "Flamebrand",
  "This enchanted blade burns with eternal fire, leaving scorched wounds on impact.",
  "rare",
  "2d6+4",
  "🗡️"
);

const excalibur = createWeapon(
  "sword-3",
  "Excalibur",
  "The legendary sword of kings. Its blade glows with holy light, striking fear into the hearts of evil.",
  "legendary",
  "3d8+10",
  "✨"
);

const plateArmor = createArmor(
  "armor-1",
  "Steel Plate Armor",
  "Heavy plate armor offering excellent protection at the cost of mobility.",
  "uncommon",
  12
);

const healthPotion = createConsumable(
  "potion-1",
  "Health Potion",
  "A vial of crimson liquid that restores vitality when consumed.",
  "common",
  30,
  5
);

const meta: Meta<typeof ItemCard> = {
  title: "4 Game/Display/ItemCard",
  component: ItemCard,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["tooltip", "compact", "detailed"],
    },
    isSelected: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof ItemCard>;

/**
 * Default detailed view
 */
export const Default: Story = {
  args: {
    item: ironSword,
    variant: "detailed",
    isSelected: false,
  },
};

/**
 * Tooltip variant - minimal info for hover
 */
export const Tooltip: Story = {
  args: {
    item: flamebrand,
    variant: "tooltip",
  },
};

/**
 * Compact variant - single line for lists
 */
export const Compact: Story = {
  args: {
    item: healthPotion,
    variant: "compact",
  },
};

/**
 * All variants comparison
 */
export const AllVariants: Story = {
  render: () => (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm text-[var(--foreground-muted)] mb-2">Tooltip</h3>
        <ItemCard item={flamebrand} variant="tooltip" />
      </div>
      <div>
        <h3 className="text-sm text-[var(--foreground-muted)] mb-2">Compact</h3>
        <div className="w-80">
          <ItemCard item={flamebrand} variant="compact" />
        </div>
      </div>
      <div>
        <h3 className="text-sm text-[var(--foreground-muted)] mb-2">Detailed</h3>
        <div className="w-80">
          <ItemCard item={flamebrand} variant="detailed" />
        </div>
      </div>
    </div>
  ),
};

/**
 * Weapon card with stats
 */
export const Weapon: Story = {
  args: {
    item: excalibur,
    variant: "detailed",
  },
};

/**
 * Armor card with protection value
 */
export const Armor: Story = {
  args: {
    item: plateArmor,
    variant: "detailed",
  },
};

/**
 * Consumable with uses
 */
export const Consumable: Story = {
  args: {
    item: healthPotion,
    variant: "detailed",
  },
};

/**
 * All rarity levels
 */
export const RarityLevels: Story = {
  render: () => {
    const items = [
      createWeapon("c", "Wooden Stick", "A simple stick.", "common", "1d4"),
      createWeapon("u", "Bronze Mace", "A sturdy mace.", "uncommon", "1d6+1"),
      createWeapon("r", "Silvered Blade", "A fine silver blade.", "rare", "1d8+3"),
      createWeapon("e", "Void Scythe", "Cuts through reality.", "epic", "2d8+5"),
      excalibur,
    ];

    return (
      <div className="space-y-3 w-80">
        {items.map((item) => (
          <ItemCard key={item.id} item={item} variant="compact" />
        ))}
      </div>
    );
  },
};

/**
 * With stat comparison (equipment)
 */
export const WithComparison: Story = {
  args: {
    item: flamebrand,
    variant: "detailed",
    comparison: [
      { stat: "Damage", current: 15, equipped: 10 },
      { stat: "STR", current: 4, equipped: 2 },
      { stat: "Weight", current: 3, equipped: 5 },
    ],
  },
};

/**
 * Selectable cards
 */
export const Selectable: Story = {
  render: () => {
    const [selected, setSelected] = useState<string | null>(null);
    const items = [ironSword, flamebrand, plateArmor, healthPotion];

    return (
      <div className="space-y-2 w-80">
        {items.map((item) => (
          <ItemCard
            key={item.id}
            item={item}
            variant="compact"
            isSelected={selected === item.id}
            onClick={() => setSelected(selected === item.id ? null : item.id)}
          />
        ))}
        <p className="text-sm text-[var(--foreground-muted)] mt-4">
          {selected ? `Selected: ${items.find((i) => i.id === selected)?.name}` : "Click to select"}
        </p>
      </div>
    );
  },
};

/**
 * Inventory list example
 */
export const InventoryList: Story = {
  render: () => {
    const items = [
      ironSword,
      flamebrand,
      plateArmor,
      healthPotion,
      createConsumable("p2", "Mana Potion", "Restores magical energy.", "uncommon", 0, 3, "💧"),
      createWeapon("bow", "Longbow", "A fine hunting bow.", "common", "1d8", "🏹"),
    ];

    return (
      <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 w-96">
        <h3 className="font-pixel text-sm text-[var(--foreground)] mb-3">INVENTORY</h3>
        <div className="space-y-1">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} variant="compact" />
          ))}
        </div>
      </div>
    );
  },
};
