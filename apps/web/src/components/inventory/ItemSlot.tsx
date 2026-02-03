"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import type { Item, ItemRarity } from "@rpg-mcp/types";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface =
  "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Rarity color mapping for borders and glows
 */
const rarityColors: Record<ItemRarity, string> = {
  common: "var(--foreground-muted)",
  uncommon: "#2ecc71",
  rare: "#3498db",
  epic: "#9b59b6",
  legendary: "#f39c12",
};

/**
 * Rarity glow styles
 */
const rarityGlows: Record<ItemRarity, string> = {
  common: "none",
  uncommon: "0 0 4px #2ecc71",
  rare: "0 0 6px #3498db",
  epic: "0 0 8px #9b59b6",
  legendary: "0 0 10px #f39c12, 0 0 20px #f39c12",
};

/**
 * Slot size variants
 */
export type ItemSlotSize = "sm" | "md" | "lg";

const sizeClasses: Record<ItemSlotSize, string> = {
  sm: "w-12 h-12", // 48px
  md: "w-16 h-16", // 64px
  lg: "w-20 h-20", // 80px
};

const iconSizes: Record<ItemSlotSize, string> = {
  sm: "text-xl",
  md: "text-2xl",
  lg: "text-3xl",
};

/**
 * Props for ItemSlot component
 */
export interface ItemSlotProps {
  /** Item to display (null for empty slot) */
  item: Item | null;
  /** Slot size */
  size?: ItemSlotSize;
  /** Whether the slot is selected */
  isSelected?: boolean;
  /** Whether the slot is hovered */
  isHovered?: boolean;
  /** Whether the slot is disabled/locked */
  isLocked?: boolean;
  /** Show quantity badge */
  showQuantity?: boolean;
  /** Click handler */
  onClick?: () => void;
  /** Focus handler */
  onFocus?: () => void;
  /** Additional CSS classes */
  className?: string;
  /** Tab index for keyboard navigation */
  tabIndex?: number;
}

/**
 * ItemSlot - Pixel-perfect inventory slot component
 *
 * Displays a single item in an 8px-aligned grid slot with rarity glow effects.
 *
 * @example
 * ```tsx
 * // Empty slot
 * <ItemSlot item={null} />
 *
 * // Item with selection
 * <ItemSlot
 *   item={sword}
 *   isSelected={selectedIndex === 0}
 *   onClick={() => selectItem(0)}
 * />
 *
 * // Locked slot
 * <ItemSlot item={null} isLocked />
 * ```
 */
export const ItemSlot = forwardRef<HTMLButtonElement, ItemSlotProps>(
  function ItemSlot(
    {
      item,
      size = "md",
      isSelected = false,
      isHovered = false,
      isLocked = false,
      showQuantity = true,
      onClick,
      onFocus,
      className,
      tabIndex,
    },
    ref
  ) {
    const isEmpty = !item;
    const rarity = item?.rarity ?? "common";

    return (
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        onFocus={onFocus}
        disabled={isLocked}
        tabIndex={tabIndex}
        className={cn(
          sizeClasses[size],
          "rounded-none p-1",
          "flex items-center justify-center",
          "relative",
          "focus:outline-none",
          pixelSurface,
          // Empty state - dashed border
          isEmpty && !isLocked && [
            "border-dashed",
            "border-[var(--foreground-muted)]/20",
          ],
          // Locked state
          isLocked && [
            "opacity-50 cursor-not-allowed",
            "bg-[var(--background-tertiary)]",
          ],
          // Has item - solid border with rarity color
          !isEmpty && [
            "border-solid",
          ],
          // Clickable
          onClick && !isLocked && "cursor-pointer",
          // Hover state (when not selected)
          !isSelected && !isLocked && isHovered && "bg-[var(--surface-elevated)]",
          // Selected state
          isSelected && "ring-2 ring-[var(--accent)]",
          className
        )}
        style={{
          // Apply rarity border color
          borderColor: !isEmpty ? rarityColors[rarity] : undefined,
          // Apply rarity glow when selected or hovered
          boxShadow: !isEmpty && (isSelected || isHovered)
            ? rarityGlows[rarity]
            : undefined,
        }}
        aria-label={item ? item.name : "Empty slot"}
        aria-pressed={isSelected}
      >
        {/* Item icon */}
        {item && (
          <span
            className={cn(
              iconSizes[size],
              "select-none",
              "leading-none"
            )}
            role="img"
            aria-hidden="true"
          >
            {item.icon ?? "📦"}
          </span>
        )}

        {/* Empty slot indicator */}
        {isEmpty && !isLocked && (
          <span className="text-[var(--foreground-muted)]/30 text-lg" aria-hidden="true">
            +
          </span>
        )}

        {/* Lock indicator */}
        {isLocked && (
          <span className="text-[var(--foreground-muted)] text-sm" aria-hidden="true">
            🔒
          </span>
        )}

        {/* Quantity badge */}
        {item && showQuantity && item.quantity > 1 && (
          <span
            className={cn(
              "absolute bottom-0 right-0",
              "px-1 min-w-[16px]",
              "text-xs font-pixel",
              "bg-[var(--surface)] text-[var(--foreground)]",
              "border border-[var(--foreground-muted)]/30"
            )}
            aria-label={`Quantity: ${item.quantity}`}
          >
            {item.quantity > 99 ? "99+" : item.quantity}
          </span>
        )}
      </button>
    );
  }
);

export default ItemSlot;
