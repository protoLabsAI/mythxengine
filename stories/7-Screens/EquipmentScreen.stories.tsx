import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { EquipmentScreen } from "@/components/screens/EquipmentScreen";
import type { Item, EquipmentSlot, EquipmentLoadout, WeaponItem, ArmorItem } from "@rpg-mcp/types";

/**
 * Helper to create equipment items
 */
const createWeapon = (
  id: string,
  name: string,
  rarity: Item["rarity"],
  icon: string,
  damage: string,
  slot: EquipmentSlot = "mainHand"
): WeaponItem => ({
  id,
  name,
  description: `A ${rarity} weapon with ${damage} damage.`,
  type: "weapon",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: rarity === "legendary" ? 1000 : 100,
  weight: 3,
  equipSlot: slot,
  stats: [
    { stat: "STR", value: rarity === "rare" ? 3 : 1, type: "flat" },
  ],
  damage,
  damageType: "physical",
  range: "melee",
  twoHanded: false,
});

const createArmor = (
  id: string,
  name: string,
  rarity: Item["rarity"],
  icon: string,
  armorValue: number,
  slot: EquipmentSlot
): ArmorItem => ({
  id,
  name,
  description: `${rarity} armor providing ${armorValue} protection.`,
  type: "armor",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: 150,
  weight: slot === "body" ? 15 : 5,
  equipSlot: slot,
  stats: [{ stat: "DEF", value: armorValue, type: "flat" }],
  armorValue,
});

// Currently equipped items
const equippedSword = createWeapon("eq-sword", "Iron Sword", "common", "⚔️", "1d8+2");
const equippedArmor = createArmor("eq-armor", "Leather Armor", "common", "🎽", 5, "body");
const equippedHelm = createArmor("eq-helm", "Leather Cap", "common", "🎩", 2, "head");

// Available items (upgrades)
const flamebrand = createWeapon("av-flame", "Flamebrand", "rare", "🗡️", "2d6+4");
const iceblade = createWeapon("av-ice", "Frost Edge", "uncommon", "❄️", "1d8+3");
const plateArmor = createArmor("av-plate", "Steel Plate", "rare", "🛡️", 12, "body");
const chainmail = createArmor("av-chain", "Chainmail", "uncommon", "⛓️", 8, "body");
const steelHelm = createArmor("av-helm", "Steel Helm", "uncommon", "🪖", 5, "head");
const warAxe = createWeapon("av-axe", "War Axe", "common", "🪓", "1d10+1");

const allItems: Item[] = [
  equippedSword,
  equippedArmor,
  equippedHelm,
  flamebrand,
  iceblade,
  plateArmor,
  chainmail,
  steelHelm,
  warAxe,
];

const availableItems: Item[] = [
  flamebrand,
  iceblade,
  plateArmor,
  chainmail,
  steelHelm,
  warAxe,
];

const currentEquipment: EquipmentLoadout = {
  head: "eq-helm",
  mainHand: "eq-sword",
  offHand: null,
  body: "eq-armor",
  hands: null,
  feet: null,
  accessory1: null,
  accessory2: null,
};

const emptyEquipment: EquipmentLoadout = {
  head: null,
  mainHand: null,
  offHand: null,
  body: null,
  hands: null,
  feet: null,
  accessory1: null,
  accessory2: null,
};

const meta: Meta<typeof EquipmentScreen> = {
  title: "7 Screens/EquipmentScreen",
  component: EquipmentScreen,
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
type Story = StoryObj<typeof EquipmentScreen>;

/**
 * Default equipment screen
 */
export const Default: Story = {
  args: {
    equipment: currentEquipment,
    inventoryItems: allItems,
    availableItems: availableItems,
  },
};

/**
 * Empty equipment
 */
export const EmptyEquipment: Story = {
  args: {
    equipment: emptyEquipment,
    inventoryItems: allItems,
    availableItems: availableItems,
  },
};

/**
 * No available items
 */
export const NoAvailableItems: Story = {
  args: {
    equipment: currentEquipment,
    inventoryItems: allItems,
    availableItems: [],
  },
};

/**
 * Interactive with equip/unequip
 */
export const Interactive: Story = {
  render: () => {
    const [equipment, setEquipment] = useState(currentEquipment);
    const [log, setLog] = useState<string[]>([]);

    const addLog = (msg: string) => setLog((prev) => [msg, ...prev.slice(0, 4)]);

    const handleEquip = (item: Item, slot: EquipmentSlot) => {
      setEquipment({ ...equipment, [slot]: item.id });
      addLog(`Equipped ${item.name} to ${slot}`);
    };

    const handleUnequip = (slot: EquipmentSlot) => {
      const itemId = equipment[slot];
      const item = allItems.find((i) => i.id === itemId);
      setEquipment({ ...equipment, [slot]: null });
      addLog(`Unequipped ${item?.name ?? slot}`);
    };

    return (
      <div className="h-full flex flex-col gap-4">
        <EquipmentScreen
          equipment={equipment}
          inventoryItems={allItems}
          availableItems={availableItems}
          onEquip={handleEquip}
          onUnequip={handleUnequip}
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
 * Stat comparison demo
 */
export const StatComparison: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="p-4 bg-blue-500/10 border border-blue-500/30 text-sm">
        <strong className="text-blue-400">Stat Comparison:</strong>
        <p className="mt-2 text-[var(--foreground-muted)]">
          Select a slot on the left, then hover over items on the right to see comparison arrows.
          ▲ = upgrade, ▼ = downgrade
        </p>
      </div>
      <EquipmentScreen
        equipment={currentEquipment}
        inventoryItems={allItems}
        availableItems={availableItems}
      />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Equipment screen showing stat comparison between equipped and available items.",
      },
    },
  },
};

/**
 * Keyboard navigation demo
 */
export const KeyboardNavDemo: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="p-4 bg-yellow-500/10 border border-yellow-500/30 text-sm">
        <strong className="text-yellow-400">Keyboard Controls:</strong>
        <ul className="mt-2 text-[var(--foreground-muted)] list-disc list-inside">
          <li>Arrow keys to navigate equipment slots (left panel)</li>
          <li>Enter to select slot, then navigate available items</li>
          <li>Enter again to move to action buttons</li>
          <li>Escape to go back between panels</li>
        </ul>
      </div>
      <EquipmentScreen
        equipment={currentEquipment}
        inventoryItems={allItems}
        availableItems={availableItems}
      />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Equipment management screen with full keyboard navigation.",
      },
    },
  },
};
