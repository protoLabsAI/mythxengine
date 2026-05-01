import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useCallback } from "react";
import { ItemGrid } from "@/components/inventory/ItemGrid";
import type { Item, WeaponItem, ConsumableItem } from "@mythxengine/types";

/**
 * Create sample items for stories
 */
const createWeapon = (
  id: string,
  name: string,
  rarity: Item["rarity"],
  icon: string
): WeaponItem => ({
  id,
  name,
  description: `A ${rarity} weapon`,
  type: "weapon",
  rarity,
  icon,
  quantity: 1,
  stackable: false,
  maxStack: 1,
  value: 100,
  weight: 2,
  equipSlot: "mainHand",
  stats: [],
  damage: "1d8",
  damageType: "physical",
  range: "melee",
  twoHanded: false,
});

const createPotion = (
  id: string,
  name: string,
  quantity: number,
  icon: string
): ConsumableItem => ({
  id,
  name,
  description: "A healing potion",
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

// Sample inventory
const sampleInventory: (Item | null)[] = [
  createWeapon("sword", "Iron Sword", "common", "⚔️"),
  createWeapon("axe", "Battle Axe", "uncommon", "🪓"),
  createWeapon("staff", "Magic Staff", "rare", "🪄"),
  createPotion("hp-1", "Health Potion", 5, "🧪"),
  createPotion("mp-1", "Mana Potion", 3, "💧"),
  createWeapon("dagger", "Shadow Dagger", "epic", "🗡️"),
  null,
  null,
  createWeapon("bow", "Longbow", "common", "🏹"),
  null,
  null,
  null,
];

const meta: Meta<typeof ItemGrid> = {
  title: "4 Game/Display/ItemGrid",
  component: ItemGrid,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    columns: {
      control: { type: "number", min: 2, max: 8 },
    },
    slotSize: {
      control: "select",
      options: ["sm", "md", "lg"],
    },
    showQuantity: { control: "boolean" },
    enabled: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof ItemGrid>;

/**
 * Default 4-column grid
 */
export const Default: Story = {
  args: {
    items: sampleInventory,
    columns: 4,
    slotSize: "md",
    showQuantity: true,
    enabled: true,
  },
};

/**
 * 5-column grid
 */
export const FiveColumns: Story = {
  args: {
    items: sampleInventory,
    columns: 5,
    slotSize: "md",
  },
};

/**
 * Small slots (compact grid)
 */
export const SmallSlots: Story = {
  args: {
    items: sampleInventory,
    columns: 6,
    slotSize: "sm",
  },
};

/**
 * Large slots
 */
export const LargeSlots: Story = {
  args: {
    items: sampleInventory.slice(0, 6),
    columns: 3,
    slotSize: "lg",
  },
};

/**
 * Empty inventory
 */
export const Empty: Story = {
  args: {
    items: Array(12).fill(null),
    columns: 4,
  },
};

/**
 * Interactive selection
 */
export const Interactive: Story = {
  render: () => {
    const [selectedIndex, setSelectedIndex] = useState<number | undefined>(undefined);
    const [inventory] = useState(sampleInventory);

    const handleSelect = useCallback((item: Item | null, index: number) => {
      setSelectedIndex(index);
    }, []);

    const selectedItem = selectedIndex !== undefined ? inventory[selectedIndex] : null;

    return (
      <div className="space-y-4">
        <ItemGrid
          items={inventory}
          columns={4}
          selectedIndex={selectedIndex}
          onSelect={handleSelect}
        />
        <div className="p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 min-h-[60px]">
          {selectedItem ? (
            <div>
              <span className="text-lg mr-2">{selectedItem.icon}</span>
              <span className="font-pixel text-sm text-[var(--foreground)]">
                {selectedItem.name}
              </span>
              <p className="text-xs text-[var(--foreground-muted)] mt-1">
                {selectedItem.description}
              </p>
            </div>
          ) : (
            <p className="text-sm text-[var(--foreground-muted)]">Click an item to see details</p>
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
    const [selectedIndex, setSelectedIndex] = useState<number>(0);
    const [inventory] = useState(sampleInventory);

    const handleSelect = useCallback((item: Item | null, index: number) => {
      setSelectedIndex(index);
      if (item) {
        console.log(`Selected: ${item.name}`);
      }
    }, []);

    return (
      <div className="space-y-4">
        <p className="text-sm text-[var(--foreground-muted)]">
          Use arrow keys or WASD to navigate, Enter to select
        </p>
        <ItemGrid
          items={inventory}
          columns={4}
          selectedIndex={selectedIndex}
          onSelect={handleSelect}
          enabled={true}
        />
        <p className="font-pixel text-xs text-[var(--foreground-muted)]">
          ↑↓←→ or WASD to navigate • Enter to select
        </p>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story:
          "Click the grid and use keyboard to navigate. Arrow keys and WASD work for 2D movement.",
      },
    },
  },
};

/**
 * Full inventory panel
 */
export const FullInventoryPanel: Story = {
  render: () => {
    const [selectedIndex, setSelectedIndex] = useState<number | undefined>(0);
    const inventory: (Item | null)[] = [
      ...sampleInventory,
      null,
      null,
      null,
      null, // 16 slots
      null,
      null,
      null,
      null, // 20 slots
    ];

    return (
      <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-pixel text-sm text-[var(--foreground)]">INVENTORY</h3>
          <span className="font-pixel text-xs text-[var(--foreground-muted)]">
            {inventory.filter(Boolean).length}/20
          </span>
        </div>
        <ItemGrid
          items={inventory}
          columns={5}
          selectedIndex={selectedIndex}
          onSelect={(_, i) => setSelectedIndex(i)}
          slotSize="md"
        />
        <p className="font-pixel text-xs text-[var(--foreground-muted)] mt-3 text-center">
          ↑↓←→ or WASD to navigate • Enter to select • Esc to back
        </p>
      </div>
    );
  },
};
