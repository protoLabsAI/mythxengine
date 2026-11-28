/**
 * Stories for ItemSlot — an inventory slot whose border carries rarity
 * through theme tokens (common --foreground-muted, uncommon --success,
 * rare --info, epic --primary, legendary --accent). Hover glow is CSS only.
 * Promoted from the app slot (#998).
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { ItemSlot, ITEM_SLOT_RARITIES } from "@mythxengine/glyphkit";

const meta: Meta<typeof ItemSlot> = {
  title: "4 Domain/ItemSlot",
  component: ItemSlot,
  parameters: { layout: "centered" },
  args: {
    item: { name: "Iron sword", icon: "🗡️", rarity: "rare" },
    size: "md",
    selected: false,
    locked: false,
    showQuantity: true,
  },
  argTypes: {
    size: { control: "inline-radio", options: ["sm", "md", "lg"] },
  },
};
export default meta;
type Story = StoryObj<typeof ItemSlot>;

const SIZES = ["sm", "md", "lg"] as const;

const label = "w-20 text-[length:var(--typo-label)] text-[var(--foreground-muted)]";

export const Playground: Story = {};

/** sm 48px, md 64px, lg 80px. */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-end gap-3">
      {SIZES.map((size) => (
        <ItemSlot
          key={size}
          size={size}
          item={{ name: `Potion (${size})`, icon: "🧪", quantity: 3 }}
        />
      ))}
    </div>
  ),
};

/** Every rarity — hover a slot to see its glow. */
export const Rarities: Story = {
  render: () => (
    <div className="flex gap-3">
      {ITEM_SLOT_RARITIES.map((rarity) => (
        <ItemSlot key={rarity} item={{ name: `${rarity} gem`, icon: "💎", rarity }} />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const rarities = Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-rarity]")).map(
      (el) => el.dataset.rarity
    );
    await expect(rarities).toEqual([...ITEM_SLOT_RARITIES]);
  },
};

/** Empty (dashed, "+") vs locked (disabled, lock glyph) — distinct, both named. */
export const EmptyAndLocked: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className={label}>empty</span>
        <ItemSlot item={null} />
      </div>
      <div className="flex items-center gap-3">
        <span className={label}>locked</span>
        <ItemSlot item={null} locked />
      </div>
      <div className="flex items-center gap-3">
        <span className={label}>locked item</span>
        <ItemSlot item={{ name: "Cursed ring", icon: "💍", rarity: "epic" }} locked />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Empty slot" })).toBeTruthy();
    await expect(canvas.getByRole("button", { name: "Locked slot" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Cursed ring, locked" })).toBeDisabled();
  },
};

/** Selected shows the rarity glow and accent ring without hover. */
export const Selected: Story = {
  render: () => (
    <div className="flex gap-3">
      {ITEM_SLOT_RARITIES.map((rarity) => (
        <ItemSlot key={rarity} selected item={{ name: `${rarity} gem`, icon: "💎", rarity }} />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "legendary gem" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  },
};

/** A small bag: a mix of items, stacks, empty and locked slots. */
export const Grid: Story = {
  render: () => (
    <div className="grid grid-cols-4 gap-2">
      <ItemSlot item={{ name: "Iron sword", icon: "🗡️", rarity: "uncommon" }} selected />
      <ItemSlot item={{ name: "Healing potion", icon: "🧪", quantity: 5 }} />
      <ItemSlot item={{ name: "Arrow", icon: "➶", quantity: 150 }} />
      <ItemSlot item={{ name: "Dragon scale", icon: "🐉", rarity: "legendary" }} />
      <ItemSlot item={null} />
      <ItemSlot item={null} />
      <ItemSlot item={null} locked />
      <ItemSlot item={null} locked />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Healing potion, 5" })).toBeTruthy();
    await expect(canvas.getByRole("button", { name: "Arrow, 150" })).toHaveTextContent("99+");
  },
};
