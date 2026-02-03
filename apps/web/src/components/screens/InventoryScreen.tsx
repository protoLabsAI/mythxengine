"use client";

import { useState, useCallback, useMemo } from "react";
import { cn } from "@/lib/utils";
import type { Item, EquipmentSlot, EquipmentLoadout } from "@rpg-mcp/types";
import { useKeyboardNav } from "@/hooks";
import { ItemGrid, ItemCard, EquipmentSlotGrid } from "@/components/inventory";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";

/**
 * Action button configuration
 */
interface ActionButton {
  id: string;
  label: string;
  enabled: boolean;
}

/**
 * Props for InventoryScreen component
 */
export interface InventoryScreenProps {
  /** Inventory items */
  items: Item[];
  /** Current equipment loadout */
  equipment: EquipmentLoadout;
  /** Maximum inventory slots */
  maxSlots?: number;
  /** Number of grid columns */
  columns?: number;
  /** Callback when item is used */
  onUseItem?: (item: Item) => void;
  /** Callback when item is equipped */
  onEquipItem?: (item: Item, slot: EquipmentSlot) => void;
  /** Callback when item is dropped */
  onDropItem?: (item: Item) => void;
  /** Callback when equipment slot is selected */
  onSelectEquipmentSlot?: (slot: EquipmentSlot, item: Item | null) => void;
  /** Callback for back/close action */
  onBack?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Pixel-perfect container styles
 */
const pixelSurface =
  "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * InventoryScreen - Full inventory management screen
 *
 * Layout:
 * ```
 * ┌────────────────┬─────────────────────────┐
 * │  EQUIPMENT     │     INVENTORY GRID      │
 * │  (paperdoll)   │  [item][item][item]     │
 * │                │  [item][item][item]     │
 * ├────────────────┼─────────────────────────┤
 * │  ITEM DETAILS  │  [Use][Equip][Drop]     │
 * └────────────────┴─────────────────────────┘
 * ```
 *
 * @example
 * ```tsx
 * <InventoryScreen
 *   items={character.inventory}
 *   equipment={character.equipment}
 *   onUseItem={handleUse}
 *   onEquipItem={handleEquip}
 *   onDropItem={handleDrop}
 *   onBack={() => closeScreen()}
 * />
 * ```
 */
export function InventoryScreen({
  items,
  equipment,
  maxSlots = 20,
  columns = 5,
  onUseItem,
  onEquipItem,
  onDropItem,
  onSelectEquipmentSlot,
  onBack,
  className,
}: InventoryScreenProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [focusArea, setFocusArea] = useState<"inventory" | "equipment" | "actions">(
    "inventory"
  );

  // Build item map for equipment lookup
  const itemMap = useMemo(() => {
    const map = new Map<string, Item>();
    items.forEach((item) => map.set(item.id, item));
    return map;
  }, [items]);

  // Pad items array to maxSlots
  const paddedItems = useMemo(() => {
    const result: (Item | null)[] = [...items];
    while (result.length < maxSlots) {
      result.push(null);
    }
    return result;
  }, [items, maxSlots]);

  const selectedItem = selectedIndex !== null ? paddedItems[selectedIndex] : null;

  // Determine available actions for selected item
  const actions = useMemo((): ActionButton[] => {
    if (!selectedItem) {
      return [
        { id: "use", label: "Use", enabled: false },
        { id: "equip", label: "Equip", enabled: false },
        { id: "drop", label: "Drop", enabled: false },
      ];
    }

    const canUse =
      selectedItem.type === "consumable" ||
      (selectedItem.type === "misc" && "usable" in selectedItem && selectedItem.usable);
    const canEquip =
      selectedItem.type === "weapon" ||
      selectedItem.type === "armor" ||
      selectedItem.type === "accessory";

    return [
      { id: "use", label: "Use", enabled: canUse },
      { id: "equip", label: "Equip", enabled: canEquip },
      { id: "drop", label: "Drop", enabled: true },
    ];
  }, [selectedItem]);

  // Action button keyboard navigation
  const [selectedAction, setSelectedAction] = useState(0);
  const { handleKeyDown: actionKeyDown, getItemProps: getActionProps } =
    useKeyboardNav({
      items: actions.length,
      orientation: "horizontal",
      enabled: focusArea === "actions",
      onSelect: (index) => {
        const action = actions[index];
        if (!action?.enabled || !selectedItem) return;
        switch (action.id) {
          case "use":
            onUseItem?.(selectedItem);
            break;
          case "equip":
            if ("equipSlot" in selectedItem && selectedItem.equipSlot) {
              onEquipItem?.(selectedItem, selectedItem.equipSlot as EquipmentSlot);
            }
            break;
          case "drop":
            onDropItem?.(selectedItem);
            break;
        }
      },
      onBack: () => setFocusArea("inventory"),
    });

  const handleItemSelect = useCallback(
    (item: Item | null, index: number) => {
      setSelectedIndex(index);
      if (item) {
        // If item selected, move focus to actions
        setFocusArea("actions");
        setSelectedAction(0);
      }
    },
    []
  );

  const handleEquipmentSelect = useCallback(
    (slot: EquipmentSlot, item: Item | null) => {
      onSelectEquipmentSlot?.(slot, item);
    },
    [onSelectEquipmentSlot]
  );

  const handleInventoryBack = useCallback(() => {
    if (selectedIndex !== null) {
      setSelectedIndex(null);
    } else {
      onBack?.();
    }
  }, [selectedIndex, onBack]);

  return (
    <div
      className={cn(
        "grid gap-4 h-full",
        "grid-cols-[auto_1fr]",
        "grid-rows-[1fr_auto]",
        className
      )}
    >
      {/* Equipment Panel (top-left) */}
      <section
        className={cn(pixelSurface, "p-4 row-span-1")}
        aria-label="Equipment"
      >
        <h2 className="font-pixel text-sm text-[var(--foreground)] mb-4">
          EQUIPMENT
        </h2>
        <EquipmentSlotGrid
          equipment={equipment}
          items={itemMap}
          onSelectSlot={handleEquipmentSelect}
          onBack={() => setFocusArea("inventory")}
          enabled={focusArea === "equipment"}
          slotSize="sm"
        />
      </section>

      {/* Inventory Grid (top-right) */}
      <section
        className={cn(pixelSurface, "p-4 overflow-auto")}
        aria-label="Inventory"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-pixel text-sm text-[var(--foreground)]">
            INVENTORY
          </h2>
          <span className="font-pixel text-xs text-[var(--foreground-muted)]">
            {items.length}/{maxSlots}
          </span>
        </div>
        <ItemGrid
          items={paddedItems}
          columns={columns}
          selectedIndex={selectedIndex ?? undefined}
          onSelect={handleItemSelect}
          onBack={handleInventoryBack}
          enabled={focusArea === "inventory"}
          slotSize="md"
        />
      </section>

      {/* Item Details (bottom-left) */}
      <section
        className={cn(pixelSurface, "p-4")}
        aria-label="Item details"
      >
        {selectedItem ? (
          <ItemCard item={selectedItem} variant="detailed" />
        ) : (
          <div className="text-center py-8 text-[var(--foreground-muted)] font-pixel text-sm">
            Select an item
          </div>
        )}
      </section>

      {/* Action Buttons (bottom-right) */}
      <section
        className={cn(
          pixelSurface,
          "p-4 flex items-center justify-end gap-2"
        )}
        aria-label="Item actions"
        onKeyDown={actionKeyDown}
      >
        {actions.map((action, index) => {
          const props = getActionProps(index);
          return (
            <PixelButton
              key={action.id}
              variant={action.enabled ? "default" : "ghost"}
              disabled={!action.enabled}
              tabIndex={props.tabIndex}
              onClick={() => {
                if (!action.enabled || !selectedItem) return;
                switch (action.id) {
                  case "use":
                    onUseItem?.(selectedItem);
                    break;
                  case "equip":
                    if ("equipSlot" in selectedItem && selectedItem.equipSlot) {
                      onEquipItem?.(
                        selectedItem,
                        selectedItem.equipSlot as EquipmentSlot
                      );
                    }
                    break;
                  case "drop":
                    onDropItem?.(selectedItem);
                    break;
                }
              }}
              className={cn(
                focusArea === "actions" &&
                  selectedAction === index &&
                  "ring-2 ring-[var(--accent)]"
              )}
            >
              {action.label}
            </PixelButton>
          );
        })}
      </section>

      {/* Navigation hint */}
      <div className="col-span-2 text-center">
        <p className="font-pixel text-xs text-[var(--foreground-muted)]">
          ↑↓←→ or WASD to navigate • Enter to select • Esc to back
        </p>
      </div>
    </div>
  );
}

export default InventoryScreen;
