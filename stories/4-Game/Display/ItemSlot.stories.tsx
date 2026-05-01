import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { ItemSlot } from "@/components/inventory/ItemSlot";
import type { Item } from "@mythxengine/types";

/**
 * Helper to create mock items
 */
const createItem = (
  id: string,
  name: string,
  type: Item["type"],
  rarity: Item["rarity"] = "common",
  icon?: string,
  quantity = 1
): Item => {
  const base = {
    id,
    name,
    description: `A ${rarity} ${type}`,
    type,
    rarity,
    icon,
    quantity,
    stackable: type === "consumable" || type === "material",
    maxStack: 99,
    value: rarity === "legendary" ? 1000 : rarity === "epic" ? 500 : 100,
    weight: 1,
  };

  if (type === "weapon") {
    return {
      ...base,
      type: "weapon",
      equipSlot: "mainHand",
      stats: [{ stat: "damage", value: 5, type: "flat" as const }],
      damage: "1d8+2",
      damageType: "physical",
      range: "melee",
      twoHanded: false,
    } as Item;
  }

  if (type === "armor") {
    return {
      ...base,
      type: "armor",
      equipSlot: "body",
      stats: [],
      armorValue: 5,
    } as Item;
  }

  if (type === "consumable") {
    return {
      ...base,
      type: "consumable",
      uses: 1,
      maxUses: 1,
      healAmount: 20,
    } as Item;
  }

  return base as Item;
};

// Sample items for stories
const swordItem = createItem("sword-1", "Iron Sword", "weapon", "common", "⚔️");
const rareSword = createItem("sword-2", "Flamebrand", "weapon", "rare", "🗡️");
const epicStaff = createItem("staff-1", "Staff of Lightning", "weapon", "epic", "🪄");
const legendaryBlade = createItem("blade-1", "Excalibur", "weapon", "legendary", "✨");
const potion = createItem("potion-1", "Health Potion", "consumable", "uncommon", "🧪", 5);
const armor = createItem("armor-1", "Steel Plate", "armor", "rare", "🛡️");
const key = createItem("key-1", "Dungeon Key", "key", "common", "🗝️");

const meta: Meta<typeof ItemSlot> = {
  title: "4 Game/Display/ItemSlot",
  component: ItemSlot,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    size: {
      control: "select",
      options: ["sm", "md", "lg"],
    },
    isSelected: { control: "boolean" },
    isHovered: { control: "boolean" },
    isLocked: { control: "boolean" },
    showQuantity: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof ItemSlot>;

/**
 * Default item slot with a common item
 */
export const Default: Story = {
  args: {
    item: swordItem,
    size: "md",
    isSelected: false,
    isHovered: false,
    showQuantity: true,
  },
};

/**
 * Empty slot state
 */
export const Empty: Story = {
  args: {
    item: null,
    size: "md",
  },
};

/**
 * Locked slot
 */
export const Locked: Story = {
  args: {
    item: null,
    size: "md",
    isLocked: true,
  },
};

/**
 * Selected slot with glow effect
 */
export const Selected: Story = {
  args: {
    item: rareSword,
    size: "md",
    isSelected: true,
  },
};

/**
 * All rarity levels
 */
export const RarityLevels: Story = {
  render: () => (
    <div className="flex gap-4 items-start">
      <div className="text-center">
        <ItemSlot item={swordItem} />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Common</span>
      </div>
      <div className="text-center">
        <ItemSlot item={potion} />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Uncommon</span>
      </div>
      <div className="text-center">
        <ItemSlot item={rareSword} />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Rare</span>
      </div>
      <div className="text-center">
        <ItemSlot item={epicStaff} />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Epic</span>
      </div>
      <div className="text-center">
        <ItemSlot item={legendaryBlade} />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Legendary</span>
      </div>
    </div>
  ),
};

/**
 * Size variants
 */
export const Sizes: Story = {
  render: () => (
    <div className="flex gap-4 items-end">
      <div className="text-center">
        <ItemSlot item={swordItem} size="sm" />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Small (48px)</span>
      </div>
      <div className="text-center">
        <ItemSlot item={rareSword} size="md" />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Medium (64px)</span>
      </div>
      <div className="text-center">
        <ItemSlot item={epicStaff} size="lg" />
        <span className="text-xs text-[var(--foreground-muted)] mt-1 block">Large (80px)</span>
      </div>
    </div>
  ),
};

/**
 * Stackable item with quantity
 */
export const Stackable: Story = {
  args: {
    item: potion,
    size: "md",
    showQuantity: true,
  },
};

/**
 * Interactive selection demo
 */
export const InteractiveSelection: Story = {
  render: () => {
    const [selected, setSelected] = useState<number | null>(null);
    const items = [swordItem, rareSword, potion, armor, null, key];

    return (
      <div className="space-y-4">
        <div className="flex gap-2 flex-wrap">
          {items.map((item, i) => (
            <ItemSlot
              key={i}
              item={item}
              isSelected={selected === i}
              onClick={() => setSelected(selected === i ? null : i)}
            />
          ))}
        </div>
        <p className="text-sm text-[var(--foreground-muted)]">
          {selected !== null
            ? `Selected: ${items[selected]?.name ?? "Empty slot"}`
            : "Click to select"}
        </p>
      </div>
    );
  },
};

/**
 * Keyboard navigation demo
 */
export const KeyboardNavDemo: Story = {
  render: () => {
    const [selectedIndex, setSelectedIndex] = useState(0);
    const items = [swordItem, rareSword, potion, armor, epicStaff, key];

    const handleKeyDown = (e: React.KeyboardEvent) => {
      switch (e.key) {
        case "ArrowRight":
        case "d":
          e.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % items.length);
          break;
        case "ArrowLeft":
        case "a":
          e.preventDefault();
          setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
          break;
      }
    };

    return (
      <div className="space-y-4" onKeyDown={handleKeyDown} tabIndex={0}>
        <div className="flex gap-2">
          {items.map((item, i) => (
            <ItemSlot
              key={i}
              item={item}
              isSelected={selectedIndex === i}
              onClick={() => setSelectedIndex(i)}
            />
          ))}
        </div>
        <p className="text-sm text-[var(--foreground-muted)]">
          Use arrow keys or A/D to navigate. Selected: {items[selectedIndex]?.name}
        </p>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Click container and use arrow keys or A/D to navigate between slots.",
      },
    },
  },
};
