"use client";

import { forwardRef, useState, useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import type { Item, EquipmentSlot, EquipmentLoadout } from "@rpg-mcp/types";
import { useKeyboardNav } from "@/hooks";
import { ItemSlot, type ItemSlotSize } from "./ItemSlot";

/**
 * Equipment slot configuration
 */
interface SlotConfig {
  slot: EquipmentSlot;
  label: string;
  gridArea: string;
}

/**
 * Paperdoll slot layout
 * ```
 *       [Head]
 * [Main] [Body] [Off]
 *       [Hands]
 *       [Feet]
 *    [Acc1] [Acc2]
 * ```
 */
const SLOT_CONFIG: SlotConfig[] = [
  { slot: "head", label: "Head", gridArea: "head" },
  { slot: "mainHand", label: "Main Hand", gridArea: "main" },
  { slot: "body", label: "Body", gridArea: "body" },
  { slot: "offHand", label: "Off Hand", gridArea: "off" },
  { slot: "hands", label: "Hands", gridArea: "hands" },
  { slot: "feet", label: "Feet", gridArea: "feet" },
  { slot: "accessory1", label: "Accessory 1", gridArea: "acc1" },
  { slot: "accessory2", label: "Accessory 2", gridArea: "acc2" },
];

/**
 * Navigation order for keyboard (follows visual flow)
 */
const NAV_ORDER: EquipmentSlot[] = [
  "head",
  "mainHand",
  "body",
  "offHand",
  "hands",
  "feet",
  "accessory1",
  "accessory2",
];

/**
 * Props for EquipmentSlotGrid component
 */
export interface EquipmentSlotGridProps {
  /** Current equipment state (slot ID -> Item ID mapping) */
  equipment: EquipmentLoadout;
  /** Map of item IDs to actual items */
  items: Map<string, Item> | Record<string, Item>;
  /** Selected slot */
  selectedSlot?: EquipmentSlot;
  /** Callback when slot is selected */
  onSelectSlot?: (slot: EquipmentSlot, item: Item | null) => void;
  /** Callback for back/cancel action */
  onBack?: () => void;
  /** Slot size */
  slotSize?: ItemSlotSize;
  /** Whether keyboard navigation is enabled */
  enabled?: boolean;
  /** Show slot labels */
  showLabels?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * EquipmentSlotGrid - Paperdoll equipment display
 *
 * Classic RPG-style equipment layout with keyboard navigation.
 *
 * @example
 * ```tsx
 * <EquipmentSlotGrid
 *   equipment={character.equipment}
 *   items={itemMap}
 *   selectedSlot={selectedEquipSlot}
 *   onSelectSlot={(slot, item) => {
 *     setSelectedEquipSlot(slot);
 *     if (item) showItemOptions(item);
 *   }}
 * />
 * ```
 */
export const EquipmentSlotGrid = forwardRef<HTMLDivElement, EquipmentSlotGridProps>(
  function EquipmentSlotGrid(
    {
      equipment,
      items,
      selectedSlot,
      onSelectSlot,
      onBack,
      slotSize = "md",
      enabled = true,
      showLabels = true,
      className,
    },
    ref
  ) {
    const itemRefs = useRef<Map<number, HTMLElement>>(new Map());
    const containerRef = useRef<HTMLDivElement | null>(null);

    // Convert items to a getter function
    const getItem = useCallback(
      (itemId: string | null): Item | null => {
        if (!itemId) return null;
        if (items instanceof Map) {
          return items.get(itemId) ?? null;
        }
        return items[itemId] ?? null;
      },
      [items]
    );

    // Find initial index from selected slot
    const getSlotIndex = (slot: EquipmentSlot | undefined) =>
      slot ? NAV_ORDER.indexOf(slot) : 0;

    const [selectedIndex, setSelectedIndex] = useState(getSlotIndex(selectedSlot));

    // Sync selected index with external selectedSlot
    useEffect(() => {
      if (selectedSlot) {
        const idx = getSlotIndex(selectedSlot);
        if (idx !== -1) {
          setSelectedIndex(idx);
        }
      }
    }, [selectedSlot]);

    const handleSelect = useCallback(
      (index: number) => {
        const slot = NAV_ORDER[index];
        if (slot) {
          const itemId = equipment[slot];
          const item = getItem(itemId);
          onSelectSlot?.(slot, item);
        }
      },
      [equipment, getItem, onSelectSlot]
    );

    const { handleKeyDown, getItemProps, focusItem } = useKeyboardNav({
      items: NAV_ORDER.length,
      columns: 1, // Treated as list for nav purposes
      wrap: true,
      onSelect: handleSelect,
      onBack,
      enabled,
      initialIndex: selectedIndex,
    });

    // Focus selected item when selection changes
    useEffect(() => {
      if (enabled) {
        focusItem(selectedIndex);
      }
    }, [selectedIndex, enabled, focusItem]);

    return (
      <div
        ref={(el) => {
          if (typeof ref === "function") {
            ref(el);
          } else if (ref) {
            ref.current = el;
          }
          containerRef.current = el;
        }}
        className={cn(
          "grid gap-2",
          "w-fit",
          className
        )}
        style={{
          gridTemplateAreas: `
            ".     head   ."
            "main  body   off"
            ".     hands  ."
            ".     feet   ."
            "acc1  .      acc2"
          `,
          gridTemplateColumns: "auto auto auto",
          gridTemplateRows: "auto auto auto auto auto",
        }}
        onKeyDown={handleKeyDown}
        role="group"
        aria-label="Equipment slots"
      >
        {SLOT_CONFIG.map((config) => {
          const navIndex = NAV_ORDER.indexOf(config.slot);
          const itemId = equipment[config.slot];
          const item = getItem(itemId);
          const isSelected = selectedIndex === navIndex;
          const itemProps = getItemProps(navIndex);

          return (
            <div
              key={config.slot}
              className="flex flex-col items-center gap-1"
              style={{ gridArea: config.gridArea }}
            >
              <ItemSlot
                ref={(el) => {
                  if (el) {
                    itemRefs.current.set(navIndex, el);
                  } else {
                    itemRefs.current.delete(navIndex);
                  }
                }}
                item={item}
                size={slotSize}
                isSelected={isSelected}
                tabIndex={itemProps.tabIndex}
                onClick={() => {
                  setSelectedIndex(navIndex);
                  handleSelect(navIndex);
                }}
                onFocus={itemProps.onFocus}
              />
              {showLabels && (
                <span
                  className={cn(
                    "text-xs font-pixel",
                    isSelected
                      ? "text-[var(--primary)]"
                      : "text-[var(--foreground-muted)]"
                  )}
                >
                  {config.label}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }
);

export default EquipmentSlotGrid;
