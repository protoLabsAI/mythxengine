"use client";

import { forwardRef, useCallback } from "react";
import type { Item } from "@rpg-mcp/types";
import { NavigableGrid } from "@/components/nav";
import { ItemSlot, type ItemSlotSize } from "./ItemSlot";

/**
 * Props for ItemGrid component
 */
export interface ItemGridProps {
  /** Array of items (null = empty slot) */
  items: (Item | null)[];
  /** Number of columns */
  columns?: number;
  /** Selected item index */
  selectedIndex?: number;
  /** Callback when item is selected */
  onSelect?: (item: Item | null, index: number) => void;
  /** Callback for back/cancel action */
  onBack?: () => void;
  /** Slot size */
  slotSize?: ItemSlotSize;
  /** Show quantity badges */
  showQuantity?: boolean;
  /** Whether keyboard navigation is enabled */
  enabled?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ItemGrid - Keyboard-navigable inventory grid
 *
 * Combines NavigableGrid with ItemSlot for a complete inventory display.
 *
 * @example
 * ```tsx
 * <ItemGrid
 *   items={inventory}
 *   columns={4}
 *   onSelect={(item, index) => {
 *     if (item) openItemMenu(item);
 *   }}
 *   onBack={() => closeInventory()}
 * />
 * ```
 */
export const ItemGrid = forwardRef<HTMLDivElement, ItemGridProps>(
  function ItemGrid(
    {
      items,
      columns = 4,
      selectedIndex,
      onSelect,
      onBack,
      slotSize = "md",
      showQuantity = true,
      enabled = true,
      className,
    },
    ref
  ) {
    const handleSelect = useCallback(
      (item: Item | null, index: number) => {
        onSelect?.(item, index);
      },
      [onSelect]
    );

    return (
      <NavigableGrid
        ref={ref}
        items={items}
        columns={columns}
        keyExtractor={(_, i) => `slot-${i}`}
        onSelect={handleSelect}
        onBack={onBack}
        enabled={enabled}
        initialIndex={selectedIndex}
        gap="sm"
        cellSize={slotSize === "sm" ? "sm" : slotSize === "lg" ? "lg" : "md"}
        className={className}
        emptyMessage="Inventory is empty"
        renderItem={(item, { isSelected, itemProps, setRef }) => (
          <ItemSlot
            ref={setRef as React.Ref<HTMLButtonElement>}
            item={item}
            size={slotSize}
            isSelected={isSelected}
            showQuantity={showQuantity}
            tabIndex={itemProps.tabIndex}
            onClick={itemProps.onClick}
            onFocus={itemProps.onFocus}
          />
        )}
      />
    );
  }
);

export default ItemGrid;
