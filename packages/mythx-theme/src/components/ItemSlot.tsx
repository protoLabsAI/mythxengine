/**
 * ItemSlot — one inventory slot: an item's icon in a square, pixel-bordered
 * button, its border coloured by rarity.
 *
 * Promoted from `apps/web/src/components/inventory/ItemSlot.tsx` (#998).
 * Differences from the app version:
 *
 * - Rarity colour is a theme token (common `--foreground-muted`, uncommon
 *   `--success`, rare `--info`, epic `--primary`, legendary `--accent`).
 * - Hover is CSS only (no `isHovered` prop / JS state): the rarity glow
 *   shows on `:hover` and while `selected`.
 * - The surface reads `--border-thick` and `--shadow-inset` instead of the
 *   app's `pixelSurface` helper.
 * - Empty and locked slots have accessible names ("Empty slot" /
 *   "Locked slot"); an item reads as its name plus quantity.
 *
 * Structural props only — no `@mythxengine/types` import, the design system
 * stays dependency-free (same rule as StakesChips / ConditionBadge).
 * The ref is forwarded to the `<button>` so grid navigation can focus slots.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export const ITEM_SLOT_RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;
export type ItemSlotRarity = (typeof ITEM_SLOT_RARITIES)[number];

export type ItemSlotSize = "sm" | "md" | "lg";

/** Glyph shown when an item has no icon of its own. */
export const DEFAULT_ITEM_ICON = "📦";

/** The structural item shape a slot renders. */
export interface ItemSlotItem {
  /** Display name — also the slot's accessible name. */
  name: string;
  /** Icon glyph (emoji or short text). @default "📦" */
  icon?: string;
  /** Stack size; a badge shows when > 1. */
  quantity?: number;
  /** Rarity. @default "common" */
  rarity?: ItemSlotRarity;
}

export interface ItemSlotProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "children"
> {
  /** Item to display; `null` renders an empty slot. */
  item: ItemSlotItem | null;
  /** Slot size: sm 48px, md 64px, lg 80px. @default "md" */
  size?: ItemSlotSize;
  /** Selected (rarity glow + accent ring, `aria-pressed`). */
  selected?: boolean;
  /** Locked — disabled and visually distinct. */
  locked?: boolean;
  /** Show the quantity badge for stacks. @default true */
  showQuantity?: boolean;
}

/** Rarity → the theme token its border and glow are coloured with. */
export const ITEM_SLOT_RARITY_TOKENS: Record<ItemSlotRarity, string> = {
  common: "--foreground-muted",
  uncommon: "--success",
  rare: "--info",
  epic: "--primary",
  legendary: "--accent",
};

/** Rarity → border colour class. */
export const ITEM_SLOT_RARITY_BORDER_CLASSES: Record<ItemSlotRarity, string> = {
  common: "border-[var(--foreground-muted)]",
  uncommon: "border-[var(--success)]",
  rare: "border-[var(--info)]",
  epic: "border-[var(--primary)]",
  legendary: "border-[var(--accent)]",
};

/*
 * Rarity glow (pixel art: hard offset shadow, no blur), layered over the
 * inset surface shadow. Two literal class sets — selected (always on) and
 * hover — so Tailwind can see every class in source.
 */
const RARITY_GLOW_CLASSES: Record<ItemSlotRarity, string> = {
  common: "[box-shadow:var(--shadow-inset)]",
  uncommon: "[box-shadow:var(--shadow-inset),2px_2px_0_var(--success)]",
  rare: "[box-shadow:var(--shadow-inset),2px_2px_0_var(--info)]",
  epic: "[box-shadow:var(--shadow-inset),2px_2px_0_var(--primary)]",
  legendary: "[box-shadow:var(--shadow-inset),2px_2px_0_var(--accent),4px_4px_0_var(--primary)]",
};

const RARITY_HOVER_GLOW_CLASSES: Record<ItemSlotRarity, string> = {
  common: "",
  uncommon: "hover:[box-shadow:var(--shadow-inset),2px_2px_0_var(--success)]",
  rare: "hover:[box-shadow:var(--shadow-inset),2px_2px_0_var(--info)]",
  epic: "hover:[box-shadow:var(--shadow-inset),2px_2px_0_var(--primary)]",
  legendary:
    "hover:[box-shadow:var(--shadow-inset),2px_2px_0_var(--accent),4px_4px_0_var(--primary)]",
};

const SIZE_CLASSES: Record<ItemSlotSize, string> = {
  sm: "w-12 h-12",
  md: "w-16 h-16",
  lg: "w-20 h-20",
};

const ICON_SIZE_CLASSES: Record<ItemSlotSize, string> = {
  sm: "text-[length:var(--typo-title)]",
  md: "text-[length:var(--typo-title)]",
  lg: "text-[length:var(--typo-heading)]",
};

/**
 * The slot's accessible name: "Healing potion, 3" / "Iron sword" /
 * "Empty slot" / "Locked slot" ("Iron sword, locked" for a locked item).
 */
export function itemSlotAccessibleName(
  item: ItemSlotItem | null,
  { locked = false, showQuantity = true }: { locked?: boolean; showQuantity?: boolean } = {}
): string {
  if (!item) return locked ? "Locked slot" : "Empty slot";
  const quantity =
    showQuantity && item.quantity !== undefined && item.quantity > 1 ? `, ${item.quantity}` : "";
  return `${item.name}${quantity}${locked ? ", locked" : ""}`;
}

/**
 * ItemSlot — rarity-bordered inventory slot button.
 *
 * @example
 * <ItemSlot item={null} />
 * <ItemSlot item={{ name: "Iron sword", icon: "🗡️", rarity: "rare" }} selected />
 * <ItemSlot item={null} locked />
 */
export const ItemSlot = React.forwardRef<HTMLButtonElement, ItemSlotProps>(function ItemSlot(
  {
    item,
    size = "md",
    selected = false,
    locked = false,
    showQuantity = true,
    className,
    disabled,
    type = "button",
    "aria-label": ariaLabel,
    ...props
  },
  ref
) {
  const isEmpty = item === null;
  const rarity: ItemSlotRarity = item?.rarity ?? "common";
  const state = locked ? "locked" : isEmpty ? "empty" : "filled";
  const quantity = item?.quantity;
  // Narrowed to `number` here so the badge render never sees `undefined`.
  const badgeQuantity =
    !isEmpty && showQuantity && quantity !== undefined && quantity > 1 ? quantity : null;

  return (
    <button
      ref={ref}
      type={type}
      disabled={locked || disabled}
      aria-pressed={selected}
      aria-label={ariaLabel ?? itemSlotAccessibleName(item, { locked, showQuantity })}
      data-state={state}
      data-rarity={isEmpty ? undefined : rarity}
      data-size={size}
      data-selected={selected || undefined}
      className={cn(
        // rounded-none: GlyphKit pixel-perfect — no border-radius
        SIZE_CLASSES[size],
        "relative flex items-center justify-center rounded-none p-1",
        "border-[length:var(--border-thick)] bg-[var(--surface)]",
        "[box-shadow:var(--shadow-inset)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
        state === "filled" && [
          "border-solid cursor-pointer",
          ITEM_SLOT_RARITY_BORDER_CLASSES[rarity],
          selected ? RARITY_GLOW_CLASSES[rarity] : RARITY_HOVER_GLOW_CLASSES[rarity],
        ],
        state === "empty" && [
          "border-dashed cursor-pointer",
          "border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]",
          "hover:bg-[var(--surface-elevated)]",
        ],
        state === "locked" && [
          "border-solid cursor-not-allowed opacity-50",
          "border-[color-mix(in_srgb,var(--foreground-muted)_50%,transparent)] bg-[var(--background-tertiary)]",
        ],
        selected && "ring-2 ring-[var(--accent)]",
        className
      )}
      {...props}
    >
      {item && (
        <span
          aria-hidden="true"
          className={cn(ICON_SIZE_CLASSES[size], "select-none leading-none", locked && "grayscale")}
        >
          {item.icon ?? DEFAULT_ITEM_ICON}
        </span>
      )}

      {isEmpty && !locked && (
        <span
          aria-hidden="true"
          className="select-none leading-none text-[length:var(--typo-title)] text-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]"
        >
          +
        </span>
      )}

      {locked && (
        <span
          aria-hidden="true"
          data-slot-lock
          className={cn(
            "select-none leading-none text-[length:var(--typo-body)] text-[var(--foreground-muted)]",
            item && "absolute top-0 right-0"
          )}
        >
          🔒
        </span>
      )}

      {badgeQuantity !== null && (
        <span
          aria-hidden="true"
          data-slot-quantity
          className={cn(
            "absolute bottom-0 right-0 min-w-4 px-1",
            "font-pixel text-[length:var(--typo-label)] leading-none",
            "bg-[var(--surface)] text-[var(--foreground)]",
            "border border-[color-mix(in_srgb,var(--foreground-muted)_30%,transparent)]"
          )}
        >
          {badgeQuantity > 99 ? "99+" : badgeQuantity}
        </span>
      )}
    </button>
  );
});
