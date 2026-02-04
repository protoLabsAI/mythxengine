import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { EquipmentSlotGrid } from "@/components/inventory/EquipmentSlotGrid";
import type { Item, EquipmentSlot, EquipmentLoadout } from "@rpg-mcp/types";

/**
 * Create sample equipment items
 */
const createEquipment = (
  id: string,
  name: string,
  slot: EquipmentSlot,
  rarity: Item["rarity"],
  icon: string
): Item => ({
  id,
  name,
  description: `Equipped in ${slot}`,
  type: slot === "mainHand" || slot === "offHand" ? "weapon" : "armor",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: 100,
  weight: 2,
  equipSlot: slot,
  stats: [],
  ...(slot === "mainHand" || slot === "offHand"
    ? { damage: "1d8", damageType: "physical" as const, range: "melee" as const, twoHanded: false }
    : { armorValue: 5 }),
} as Item);

// Sample equipment
const helmet = createEquipment("helm", "Iron Helm", "head", "common", "🪖");
const sword = createEquipment("sword", "Steel Sword", "mainHand", "uncommon", "⚔️");
const shield = createEquipment("shield", "Tower Shield", "offHand", "common", "🛡️");
const armor = createEquipment("armor", "Plate Mail", "body", "rare", "🎽");
const gloves = createEquipment("gloves", "Leather Gloves", "hands", "common", "🧤");
const boots = createEquipment("boots", "Swift Boots", "feet", "uncommon", "👢");
const ring1 = createEquipment("ring1", "Ring of Power", "accessory1", "epic", "💍");
const amulet = createEquipment("ring2", "Amulet of Life", "accessory2", "rare", "📿");

// Item map
const itemMap = new Map<string, Item>([
  [helmet.id, helmet],
  [sword.id, sword],
  [shield.id, shield],
  [armor.id, armor],
  [gloves.id, gloves],
  [boots.id, boots],
  [ring1.id, ring1],
  [amulet.id, amulet],
]);

// Full loadout
const fullLoadout: EquipmentLoadout = {
  head: helmet.id,
  mainHand: sword.id,
  offHand: shield.id,
  body: armor.id,
  hands: gloves.id,
  feet: boots.id,
  accessory1: ring1.id,
  accessory2: amulet.id,
};

// Partial loadout
const partialLoadout: EquipmentLoadout = {
  head: null,
  mainHand: sword.id,
  offHand: null,
  body: armor.id,
  hands: null,
  feet: boots.id,
  accessory1: null,
  accessory2: null,
};

// Empty loadout
const emptyLoadout: EquipmentLoadout = {
  head: null,
  mainHand: null,
  offHand: null,
  body: null,
  hands: null,
  feet: null,
  accessory1: null,
  accessory2: null,
};

const meta: Meta<typeof EquipmentSlotGrid> = {
  title: "4 Game/Display/EquipmentSlotGrid",
  component: EquipmentSlotGrid,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    slotSize: {
      control: "select",
      options: ["sm", "md", "lg"],
    },
    showLabels: { control: "boolean" },
    enabled: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof EquipmentSlotGrid>;

/**
 * Fully equipped character
 */
export const FullyEquipped: Story = {
  args: {
    equipment: fullLoadout,
    items: itemMap,
    slotSize: "md",
    showLabels: true,
    enabled: true,
  },
};

/**
 * Partially equipped
 */
export const PartiallyEquipped: Story = {
  args: {
    equipment: partialLoadout,
    items: itemMap,
    slotSize: "md",
    showLabels: true,
  },
};

/**
 * Empty equipment
 */
export const Empty: Story = {
  args: {
    equipment: emptyLoadout,
    items: itemMap,
    slotSize: "md",
    showLabels: true,
  },
};

/**
 * Small size variant
 */
export const SmallSize: Story = {
  args: {
    equipment: fullLoadout,
    items: itemMap,
    slotSize: "sm",
    showLabels: true,
  },
};

/**
 * Without labels
 */
export const WithoutLabels: Story = {
  args: {
    equipment: fullLoadout,
    items: itemMap,
    slotSize: "md",
    showLabels: false,
  },
};

/**
 * Interactive selection
 */
export const Interactive: Story = {
  render: () => {
    const [selectedSlot, setSelectedSlot] = useState<EquipmentSlot | undefined>(undefined);

    const handleSelect = (slot: EquipmentSlot) => {
      setSelectedSlot(slot);
    };

    const selectedItem = selectedSlot ? itemMap.get(fullLoadout[selectedSlot] ?? "") : null;

    return (
      <div className="flex gap-8">
        <EquipmentSlotGrid
          equipment={fullLoadout}
          items={itemMap}
          selectedSlot={selectedSlot}
          onSelectSlot={handleSelect}
          slotSize="md"
          showLabels
        />
        <div className="w-48 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
          <h4 className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
            {selectedSlot ? selectedSlot.toUpperCase() : "SELECT SLOT"}
          </h4>
          {selectedItem ? (
            <div>
              <span className="text-2xl">{selectedItem.icon}</span>
              <p className="font-pixel text-sm text-[var(--foreground)] mt-1">
                {selectedItem.name}
              </p>
              <p className="text-xs text-[var(--foreground-muted)] mt-1">
                {selectedItem.rarity}
              </p>
            </div>
          ) : selectedSlot ? (
            <p className="text-xs text-[var(--foreground-muted)]">Empty slot</p>
          ) : (
            <p className="text-xs text-[var(--foreground-muted)]">
              Click a slot to select
            </p>
          )}
        </div>
      </div>
    );
  },
};

/**
 * Keyboard navigation demo
 */
export const KeyboardNavigation: Story = {
  render: () => {
    const [selectedSlot, setSelectedSlot] = useState<EquipmentSlot | undefined>("head");

    return (
      <div className="space-y-4">
        <p className="text-sm text-[var(--foreground-muted)]">
          Use arrow keys or WASD to navigate through equipment slots
        </p>
        <EquipmentSlotGrid
          equipment={fullLoadout}
          items={itemMap}
          selectedSlot={selectedSlot}
          onSelectSlot={(slot) => setSelectedSlot(slot)}
          slotSize="md"
          showLabels
          enabled
        />
        <p className="font-pixel text-xs text-[var(--foreground-muted)]">
          Selected: {selectedSlot ?? "none"}
        </p>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Click the paperdoll and use keyboard to navigate. The navigation follows visual layout.",
      },
    },
  },
};

/**
 * Character sheet panel
 */
export const CharacterSheetPanel: Story = {
  render: () => (
    <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
      <h3 className="font-pixel text-sm text-[var(--foreground)] mb-4">EQUIPMENT</h3>
      <div className="flex justify-center">
        <EquipmentSlotGrid
          equipment={fullLoadout}
          items={itemMap}
          slotSize="md"
          showLabels
        />
      </div>
      <div className="mt-4 pt-4 border-t border-[var(--foreground-muted)]/30">
        <div className="flex justify-between text-xs">
          <span className="text-[var(--foreground-muted)]">Total Armor:</span>
          <span className="text-[var(--foreground)]">42</span>
        </div>
        <div className="flex justify-between text-xs mt-1">
          <span className="text-[var(--foreground-muted)]">Total Weight:</span>
          <span className="text-[var(--foreground)]">28.5 lb</span>
        </div>
      </div>
    </div>
  ),
};
