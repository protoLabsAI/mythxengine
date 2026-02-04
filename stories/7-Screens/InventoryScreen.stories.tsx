import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { InventoryScreen } from "@/components/screens/InventoryScreen";
import type { Item, EquipmentSlot, EquipmentLoadout, WeaponItem, ArmorItem, ConsumableItem } from "@rpg-mcp/types";

/**
 * Helper to create items
 */
const createWeapon = (
  id: string,
  name: string,
  rarity: Item["rarity"],
  icon: string,
  slot: EquipmentSlot = "mainHand"
): WeaponItem => ({
  id,
  name,
  description: `A ${rarity} weapon forged with skill.`,
  type: "weapon",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: rarity === "legendary" ? 1000 : 100,
  weight: 3,
  equipSlot: slot,
  stats: [{ stat: "STR", value: 2, type: "flat" }],
  damage: "1d8+2",
  damageType: "physical",
  range: "melee",
  twoHanded: false,
});

const createArmor = (
  id: string,
  name: string,
  rarity: Item["rarity"],
  icon: string,
  slot: EquipmentSlot = "body"
): ArmorItem => ({
  id,
  name,
  description: `Protective ${rarity} armor.`,
  type: "armor",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: 150,
  weight: 15,
  equipSlot: slot,
  stats: [],
  armorValue: 8,
});

const createPotion = (
  id: string,
  name: string,
  quantity: number,
  icon: string
): ConsumableItem => ({
  id,
  name,
  description: "Restores health when consumed.",
  type: "consumable",
  rarity: "common",
  icon,
  quantity,
  stackable: true,
  maxStack: 99,
  value: 25,
  weight: 0.1,
  uses: 1,
  maxUses: 1,
  healAmount: 30,
});

// Sample items
const sampleItems: Item[] = [
  createWeapon("sword-1", "Iron Sword", "common", "⚔️"),
  createWeapon("sword-2", "Flamebrand", "rare", "🗡️"),
  createWeapon("axe-1", "Battle Axe", "uncommon", "🪓"),
  createArmor("helm-1", "Steel Helm", "common", "🪖", "head"),
  createArmor("armor-1", "Plate Mail", "rare", "🛡️"),
  createPotion("hp-1", "Health Potion", 5, "🧪"),
  createPotion("mp-1", "Mana Potion", 3, "💧"),
  createWeapon("bow-1", "Longbow", "common", "🏹"),
];

const sampleEquipment: EquipmentLoadout = {
  head: null,
  mainHand: "sword-1",
  offHand: null,
  body: "armor-1",
  hands: null,
  feet: null,
  accessory1: null,
  accessory2: null,
};

const meta: Meta<typeof InventoryScreen> = {
  title: "7 Screens/InventoryScreen",
  component: InventoryScreen,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="h-screen p-4 bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof InventoryScreen>;

/**
 * Default inventory screen
 */
export const Default: Story = {
  args: {
    items: sampleItems,
    equipment: sampleEquipment,
    maxSlots: 20,
    columns: 5,
  },
};

/**
 * With action handlers
 */
export const WithActions: Story = {
  render: () => {
    const [items, setItems] = useState(sampleItems);
    const [equipment, setEquipment] = useState(sampleEquipment);
    const [log, setLog] = useState<string[]>([]);

    const addLog = (msg: string) => setLog((prev) => [msg, ...prev.slice(0, 4)]);

    return (
      <div className="h-full flex flex-col gap-4">
        <InventoryScreen
          items={items}
          equipment={equipment}
          maxSlots={20}
          columns={5}
          onUseItem={(item) => addLog(`Used: ${item.name}`)}
          onEquipItem={(item, slot) => {
            addLog(`Equipped ${item.name} to ${slot}`);
            setEquipment({ ...equipment, [slot]: item.id });
          }}
          onDropItem={(item) => {
            addLog(`Dropped: ${item.name}`);
            setItems(items.filter((i) => i.id !== item.id));
          }}
          onBack={() => addLog("Back pressed")}
        />
        <div className="p-2 bg-[var(--surface)] border border-[var(--foreground-muted)]/30 text-xs">
          <strong>Log:</strong>
          {log.map((l, i) => (
            <div key={i} className="text-[var(--foreground-muted)]">{l}</div>
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Empty inventory
 */
export const EmptyInventory: Story = {
  args: {
    items: [],
    equipment: {
      head: null,
      mainHand: null,
      offHand: null,
      body: null,
      hands: null,
      feet: null,
      accessory1: null,
      accessory2: null,
    },
    maxSlots: 20,
    columns: 5,
  },
};

/**
 * Full inventory
 */
export const FullInventory: Story = {
  render: () => {
    const fullItems: Item[] = Array.from({ length: 20 }, (_, i) =>
      i < sampleItems.length
        ? sampleItems[i]
        : createPotion(`item-${i}`, `Item ${i + 1}`, 1, "📦")
    );

    return (
      <InventoryScreen
        items={fullItems}
        equipment={sampleEquipment}
        maxSlots={20}
        columns={5}
      />
    );
  },
};

/**
 * Keyboard navigation instructions
 */
export const KeyboardNavDemo: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 text-sm">
        <strong className="text-yellow-400">Keyboard Controls:</strong>
        <ul className="mt-2 text-[var(--foreground-muted)] list-disc list-inside">
          <li>Arrow keys or WASD to navigate inventory grid</li>
          <li>Enter to select item</li>
          <li>Tab to move between inventory and actions</li>
          <li>Escape to go back/deselect</li>
        </ul>
      </div>
      <InventoryScreen
        items={sampleItems}
        equipment={sampleEquipment}
        maxSlots={20}
        columns={5}
      />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Full inventory screen with keyboard navigation support.",
      },
    },
  },
};
