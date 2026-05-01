"use client";

import { useState, useMemo } from "react";
import { cn } from "@/lib/utils";
import type { CharacterInventory, Item, ItemRarity } from "@mythxengine/types";
import { ItemGrid } from "./ItemGrid";
import { EquipmentSlotGrid } from "./EquipmentSlotGrid";
import { ItemCard } from "./ItemCard";
import {
  InventoryFilterBar,
  type ItemFilterCategory,
  type ItemSortOption,
} from "./InventoryFilterBar";

/**
 * Inventory tab options
 */
export type InventoryTab = "items" | "equipment";

/**
 * Props for InventoryPanel
 */
export interface InventoryPanelProps {
  /** Character's inventory data */
  inventory: CharacterInventory;
  /** Character name for display */
  characterName?: string;
  /** Currently active tab */
  activeTab?: InventoryTab;
  /** Callback when tab changes */
  onTabChange?: (tab: InventoryTab) => void;
  /** Callback when an item is selected */
  onSelectItem?: (item: Item) => void;
  /** Whether the panel is in compact mode */
  compact?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Rarity sort order (higher = better)
 */
const RARITY_ORDER: Record<ItemRarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

/**
 * Filter items by category
 */
function filterItems(items: Item[], filter: ItemFilterCategory): Item[] {
  if (filter === "all") return items;
  return items.filter((item) => item.type === filter);
}

/**
 * Sort items by the selected option
 */
function sortItems(items: Item[], sortBy: ItemSortOption): Item[] {
  return [...items].sort((a, b) => {
    switch (sortBy) {
      case "name":
        return a.name.localeCompare(b.name);
      case "rarity":
        return RARITY_ORDER[b.rarity ?? "common"] - RARITY_ORDER[a.rarity ?? "common"];
      case "value":
        return (b.value ?? 0) - (a.value ?? 0);
      case "type":
        return a.type.localeCompare(b.type);
      default:
        return 0;
    }
  });
}

/**
 * InventoryPanel - Main inventory management container
 *
 * Tabbed interface with Items and Equipment views.
 * Items tab shows a filterable, sortable grid of inventory items.
 * Equipment tab shows the paperdoll equipment slot grid.
 *
 * @example
 * ```tsx
 * <InventoryPanel
 *   inventory={character.inventory}
 *   characterName="Kael"
 *   onSelectItem={(item) => showItemDetails(item)}
 * />
 * ```
 */
export function InventoryPanel({
  inventory,
  characterName,
  activeTab: controlledTab,
  onTabChange,
  onSelectItem,
  compact = false,
  className,
}: InventoryPanelProps) {
  const [internalTab, setInternalTab] = useState<InventoryTab>("items");
  const [filter, setFilter] = useState<ItemFilterCategory>("all");
  const [sortBy, setSortBy] = useState<ItemSortOption>("type");
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);

  const activeTab = controlledTab ?? internalTab;

  const handleTabChange = (tab: InventoryTab) => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      setInternalTab(tab);
    }
  };

  // Filter and sort items
  const displayItems = useMemo(() => {
    const filtered = filterItems(inventory.items, filter);
    return sortItems(filtered, sortBy);
  }, [inventory.items, filter, sortBy]);

  // Build item map for equipment grid lookup
  const itemMap = useMemo(() => {
    const map: Record<string, Item> = {};
    for (const item of inventory.items) {
      map[item.id] = item;
    }
    return map;
  }, [inventory.items]);

  // Pad items array with nulls to fill the grid
  const gridItems = useMemo(() => {
    const padded: (Item | null)[] = [...displayItems];
    const minSlots = compact ? 12 : 20;
    while (padded.length < Math.min(inventory.maxSlots, minSlots)) {
      padded.push(null);
    }
    return padded;
  }, [displayItems, inventory.maxSlots, compact]);

  const handleItemSelect = (item: Item | null, _index: number) => {
    if (item) {
      setSelectedItem(item);
      onSelectItem?.(item);
    }
  };

  const usedSlots = inventory.items.length;
  const weightCurrent = inventory.weight?.current ?? 0;
  const weightMax = inventory.weight?.max ?? 0;

  return (
    <div className={cn("flex flex-col h-full", className)}>
      {/* Header: character name + gold + capacity */}
      <div className="px-3 py-2 border-b-2 border-[var(--foreground-muted)]/30 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] uppercase tracking-wider">
            {characterName ? `${characterName}'s Inventory` : "Inventory"}
          </h3>
        </div>
        <div className="flex items-center gap-3">
          {/* Gold display */}
          <span className="text-[length:var(--typo-body)] font-pixel text-[var(--warning)] font-mono">
            {inventory.gold}g
          </span>
          {/* Slot counter */}
          <span className="text-[10px] font-pixel text-[var(--foreground-muted)] font-mono">
            {usedSlots}/{inventory.maxSlots}
          </span>
        </div>
      </div>

      {/* Weight bar (if weight tracking enabled) */}
      {inventory.weight && (
        <div className="px-3 py-1 border-b border-[var(--foreground-muted)]/20">
          <div className="flex items-center justify-between mb-0.5">
            <span className="text-[9px] font-pixel text-[var(--foreground-muted)]">Weight</span>
            <span className="text-[9px] font-pixel text-[var(--foreground-muted)] font-mono">
              {weightCurrent}/{weightMax}
            </span>
          </div>
          <div className="h-1 w-full bg-[var(--foreground-muted)]/20 overflow-hidden">
            <div
              className={cn(
                "h-full transition-[width] duration-200 [transition-timing-function:steps(8,end)]",
                weightCurrent / weightMax > 1
                  ? "bg-[var(--error)]"
                  : weightCurrent / weightMax > 0.66
                    ? "bg-[var(--warning)]"
                    : "bg-[var(--success)]"
              )}
              style={{ width: `${Math.min(100, (weightCurrent / weightMax) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Tab bar */}
      <div className="flex border-b-2 border-[var(--foreground-muted)]/30">
        {(["items", "equipment"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => handleTabChange(tab)}
            className={cn(
              "flex-1 px-3 py-1.5 text-[10px] font-pixel uppercase tracking-wider",
              activeTab === tab
                ? "text-[var(--accent)] border-b-2 border-[var(--accent)] -mb-[2px]"
                : "text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {activeTab === "items" && (
          <div className="flex flex-col h-full">
            {/* Filter bar */}
            <div className="px-3 py-2 border-b border-[var(--foreground-muted)]/20">
              <InventoryFilterBar
                activeFilter={filter}
                onFilterChange={setFilter}
                sortBy={sortBy}
                onSortChange={setSortBy}
              />
            </div>

            {/* Item grid */}
            {inventory.mode === "itemized" ? (
              <div className="flex-1 p-3">
                <ItemGrid
                  items={gridItems}
                  columns={compact ? 3 : 4}
                  slotSize={compact ? "sm" : "md"}
                  onSelect={handleItemSelect}
                />
              </div>
            ) : (
              /* Narrative mode fallback */
              <div className="px-3 py-4 space-y-3">
                {inventory.narrative && (
                  <>
                    {inventory.narrative.weapons.length > 0 && (
                      <div>
                        <h4 className="text-[10px] font-pixel text-[var(--foreground-muted)] uppercase mb-1">
                          Weapons
                        </h4>
                        <ul className="space-y-0.5">
                          {inventory.narrative.weapons.map((w, i) => (
                            <li
                              key={i}
                              className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-secondary)] pl-2 border-l-2 border-[var(--foreground-muted)]/30"
                            >
                              {w}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {inventory.narrative.armor && (
                      <div>
                        <h4 className="text-[10px] font-pixel text-[var(--foreground-muted)] uppercase mb-1">
                          Armor
                        </h4>
                        <p className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-secondary)] pl-2 border-l-2 border-[var(--foreground-muted)]/30">
                          {inventory.narrative.armor}
                        </p>
                      </div>
                    )}
                    {inventory.narrative.gear.length > 0 && (
                      <div>
                        <h4 className="text-[10px] font-pixel text-[var(--foreground-muted)] uppercase mb-1">
                          Gear
                        </h4>
                        <ul className="space-y-0.5">
                          {inventory.narrative.gear.map((g, i) => (
                            <li
                              key={i}
                              className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-secondary)] pl-2 border-l-2 border-[var(--foreground-muted)]/30"
                            >
                              {g}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "equipment" && (
          <div className="p-3 flex flex-col items-center gap-4">
            <EquipmentSlotGrid
              equipment={inventory.equipped}
              items={itemMap}
              slotSize={compact ? "sm" : "md"}
              onSelectSlot={(_slot, item) => {
                if (item) {
                  setSelectedItem(item);
                  onSelectItem?.(item);
                }
              }}
            />
          </div>
        )}
      </div>

      {/* Selected item detail (bottom drawer) */}
      {selectedItem && (
        <div className="border-t-2 border-[var(--foreground-muted)]/30 p-3 max-h-48 overflow-y-auto">
          <div className="flex items-start justify-between mb-1">
            <h4 className="text-[10px] font-pixel text-[var(--foreground-muted)] uppercase">
              Item Detail
            </h4>
            <button
              type="button"
              onClick={() => setSelectedItem(null)}
              className="text-[10px] font-pixel text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
            >
              Close
            </button>
          </div>
          <ItemCard item={selectedItem} variant="detailed" />
        </div>
      )}
    </div>
  );
}
