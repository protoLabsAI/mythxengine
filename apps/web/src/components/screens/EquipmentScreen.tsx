"use client";

import { useState, useCallback, useMemo } from "react";
import { cn } from "@/lib/utils";
import type {
  Item,
  EquipmentSlot,
  EquipmentLoadout,
  WeaponItem,
  ArmorItem,
} from "@rpg-mcp/types";
import { useKeyboardNav } from "@/hooks";
import { EquipmentSlotGrid } from "@/components/inventory";
import { ItemCard } from "@/components/inventory";
import { NavigableList } from "@/components/nav";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";

/**
 * Stat comparison entry
 */
interface StatComparison {
  stat: string;
  current: number;
  newValue: number;
}

/**
 * Calculate stat comparison between items
 */
function calculateComparison(
  current: Item | null,
  newItem: Item
): StatComparison[] {
  const comparisons: StatComparison[] = [];

  // Compare damage for weapons
  if (newItem.type === "weapon") {
    const _newWeapon = newItem as WeaponItem;
    // Simple damage comparison (just show the dice expression for now)
    comparisons.push({
      stat: "Damage",
      current: 0, // Would need to parse dice expression
      newValue: 1, // Simplified
    });
  }

  // Compare armor for armor items
  if (newItem.type === "armor") {
    const newArmor = newItem as ArmorItem;
    const currentArmor = current?.type === "armor" ? (current as ArmorItem).armorValue : 0;
    comparisons.push({
      stat: "Armor",
      current: currentArmor,
      newValue: newArmor.armorValue,
    });
  }

  // Compare stat modifiers
  if ("stats" in newItem && newItem.stats) {
    for (const mod of newItem.stats) {
      const currentMod =
        current && "stats" in current && current.stats
          ? current.stats.find((s) => s.stat === mod.stat)?.value ?? 0
          : 0;
      comparisons.push({
        stat: mod.stat,
        current: currentMod,
        newValue: mod.value,
      });
    }
  }

  return comparisons;
}

/**
 * Props for EquipmentScreen component
 */
export interface EquipmentScreenProps {
  /** Current equipment loadout */
  equipment: EquipmentLoadout;
  /** All items in inventory (for looking up equipped items) */
  inventoryItems: Item[];
  /** Available items that can be equipped */
  availableItems: Item[];
  /** Callback when item is equipped */
  onEquip?: (item: Item, slot: EquipmentSlot) => void;
  /** Callback when slot is unequipped */
  onUnequip?: (slot: EquipmentSlot) => void;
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
 * EquipmentScreen - Dedicated equipment management screen
 *
 * Focuses on equip/unequip with stat comparison indicators (▲/▼).
 *
 * Layout:
 * ```
 * ┌────────────────┬─────────────────────────┐
 * │  EQUIPPED      │     AVAILABLE ITEMS     │
 * │  (paperdoll)   │  [item] +2 ATK ▲        │
 * │                │  [item] -1 DEF ▼        │
 * ├────────────────┼─────────────────────────┤
 * │  ITEM DETAILS  │  [Equip] [Unequip]      │
 * └────────────────┴─────────────────────────┘
 * ```
 *
 * @example
 * ```tsx
 * <EquipmentScreen
 *   equipment={character.equipment}
 *   inventoryItems={allItems}
 *   availableItems={equippableItems}
 *   onEquip={(item, slot) => equipItem(item, slot)}
 *   onUnequip={(slot) => unequipSlot(slot)}
 *   onBack={() => closeScreen()}
 * />
 * ```
 */
export function EquipmentScreen({
  equipment,
  inventoryItems,
  availableItems,
  onEquip,
  onUnequip,
  onBack,
  className,
}: EquipmentScreenProps) {
  const [selectedSlot, setSelectedSlot] = useState<EquipmentSlot | null>(null);
  const [selectedItemIndex, setSelectedItemIndex] = useState<number | null>(null);
  const [focusArea, setFocusArea] = useState<
    "equipment" | "available" | "actions"
  >("equipment");

  // Build item map for equipment lookup
  const itemMap = useMemo(() => {
    const map = new Map<string, Item>();
    inventoryItems.forEach((item) => map.set(item.id, item));
    return map;
  }, [inventoryItems]);

  // Get currently equipped item for selected slot
  const equippedItem = useMemo(() => {
    if (!selectedSlot) return null;
    const itemId = equipment[selectedSlot];
    return itemId ? itemMap.get(itemId) ?? null : null;
  }, [selectedSlot, equipment, itemMap]);

  // Filter available items by selected slot
  const filteredItems = useMemo(() => {
    if (!selectedSlot) return availableItems;
    return availableItems.filter((item) => {
      if (!("equipSlot" in item)) return false;
      return item.equipSlot === selectedSlot;
    });
  }, [availableItems, selectedSlot]);

  const selectedItem =
    selectedItemIndex !== null ? filteredItems[selectedItemIndex] : null;

  // Calculate stat comparison for selected item
  const comparison = useMemo(() => {
    if (!selectedItem) return undefined;
    return calculateComparison(equippedItem, selectedItem).map((c) => ({
      stat: c.stat,
      current: c.newValue,
      equipped: c.current,
    }));
  }, [selectedItem, equippedItem]);

  // Action buttons
  const actions = [
    {
      id: "equip",
      label: "Equip",
      enabled: !!selectedItem && !!selectedSlot,
      action: () => {
        if (selectedItem && selectedSlot) {
          onEquip?.(selectedItem, selectedSlot);
        }
      },
    },
    {
      id: "unequip",
      label: "Unequip",
      enabled: !!equippedItem && !!selectedSlot,
      action: () => {
        if (selectedSlot) {
          onUnequip?.(selectedSlot);
        }
      },
    },
  ];

  const [selectedAction, setSelectedAction] = useState(0);
  const { handleKeyDown: actionKeyDown, getItemProps: getActionProps } =
    useKeyboardNav({
      items: actions.length,
      orientation: "horizontal",
      enabled: focusArea === "actions",
      onSelect: (index) => {
        const action = actions[index];
        if (action?.enabled) {
          action.action();
        }
      },
      onBack: () => setFocusArea("available"),
    });

  const handleSlotSelect = useCallback(
    (slot: EquipmentSlot, _item: Item | null) => {
      setSelectedSlot(slot);
      setSelectedItemIndex(null);
      setFocusArea("available");
    },
    []
  );

  const handleItemSelect = useCallback(
    (item: Item, index: number) => {
      setSelectedItemIndex(index);
      setFocusArea("actions");
      setSelectedAction(0);
    },
    []
  );

  return (
    <div
      className={cn(
        "grid gap-4 h-full",
        "grid-cols-[auto_1fr]",
        "grid-rows-[1fr_auto]",
        className
      )}
    >
      {/* Equipment Panel (left) */}
      <section
        className={cn(pixelSurface, "p-4 row-span-1")}
        aria-label="Equipped items"
      >
        <h2 className="font-pixel text-sm text-[var(--foreground)] mb-4">
          EQUIPPED
        </h2>
        <EquipmentSlotGrid
          equipment={equipment}
          items={itemMap}
          selectedSlot={selectedSlot ?? undefined}
          onSelectSlot={handleSlotSelect}
          onBack={onBack}
          enabled={focusArea === "equipment"}
          slotSize="md"
          showLabels
        />
      </section>

      {/* Available Items (right) */}
      <section
        className={cn(pixelSurface, "p-4 overflow-auto")}
        aria-label="Available items"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-pixel text-sm text-[var(--foreground)]">
            AVAILABLE ITEMS
          </h2>
          {selectedSlot && (
            <span className="font-pixel text-xs text-[var(--primary)]">
              {selectedSlot.replace(/([A-Z])/g, " $1").trim()}
            </span>
          )}
        </div>

        {filteredItems.length > 0 ? (
          <NavigableList
            items={filteredItems}
            keyExtractor={(item) => item.id}
            renderItem={(item, { isSelected, itemProps, setRef, index }) => {
              const itemComparison = calculateComparison(equippedItem, item);

              return (
                <button
                  ref={setRef as React.Ref<HTMLButtonElement>}
                  type="button"
                  tabIndex={itemProps.tabIndex}
                  onClick={() => handleItemSelect(item, index)}
                  onFocus={itemProps.onFocus}
                  className={cn(
                    "w-full text-left focus:outline-none",
                    "flex items-center gap-3 p-2",
                    "bg-[var(--surface)] border-2",
                    isSelected
                      ? "border-[var(--accent)]"
                      : "border-[var(--foreground-muted)]/30"
                  )}
                >
                  <span className="text-xl">{item.icon ?? "📦"}</span>
                  <span className="font-pixel text-sm text-[var(--foreground)] flex-1 truncate">
                    {item.name}
                  </span>
                  {/* Comparison indicators */}
                  <div className="flex gap-2">
                    {itemComparison.map((c, i) => {
                      const diff = c.newValue - c.current;
                      if (diff === 0) return null;
                      return (
                        <span
                          key={i}
                          className={cn(
                            "font-pixel text-xs",
                            diff > 0 ? "text-green-400" : "text-red-400"
                          )}
                        >
                          {c.stat}: {diff > 0 ? "▲" : "▼"}
                        </span>
                      );
                    })}
                  </div>
                </button>
              );
            }}
            onSelect={(item, index) => handleItemSelect(item, index)}
            onBack={() => setFocusArea("equipment")}
            enabled={focusArea === "available"}
            initialIndex={selectedItemIndex ?? 0}
            gap="sm"
          />
        ) : (
          <p className="text-center py-8 text-[var(--foreground-muted)] font-pixel text-sm">
            {selectedSlot
              ? "No items available for this slot"
              : "Select an equipment slot"}
          </p>
        )}
      </section>

      {/* Item Details (bottom-left) */}
      <section
        className={cn(pixelSurface, "p-4")}
        aria-label="Item comparison"
      >
        {selectedItem ? (
          <ItemCard
            item={selectedItem}
            variant="detailed"
            comparison={comparison}
          />
        ) : equippedItem ? (
          <div>
            <p className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
              Currently equipped:
            </p>
            <ItemCard item={equippedItem} variant="detailed" />
          </div>
        ) : (
          <div className="text-center py-8 text-[var(--foreground-muted)] font-pixel text-sm">
            Select an item to compare
          </div>
        )}
      </section>

      {/* Action Buttons (bottom-right) */}
      <section
        className={cn(
          pixelSurface,
          "p-4 flex items-center justify-end gap-2"
        )}
        aria-label="Equipment actions"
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
              onClick={() => action.enabled && action.action()}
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

export default EquipmentScreen;
