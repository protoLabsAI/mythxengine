"use client";

import { cn } from "@/lib/utils";
import type { ItemType } from "@rpg-mcp/types";

/**
 * Filter category configuration
 */
export type ItemFilterCategory = "all" | ItemType;

/**
 * Sort options for inventory
 */
export type ItemSortOption = "name" | "rarity" | "value" | "type";

/**
 * Props for InventoryFilterBar
 */
export interface InventoryFilterBarProps {
  /** Currently selected category filter */
  activeFilter: ItemFilterCategory;
  /** Callback when filter changes */
  onFilterChange: (filter: ItemFilterCategory) => void;
  /** Currently selected sort option */
  sortBy: ItemSortOption;
  /** Callback when sort changes */
  onSortChange: (sort: ItemSortOption) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Filter chip configuration
 */
const FILTER_CHIPS: { value: ItemFilterCategory; label: string }[] = [
  { value: "all", label: "All" },
  { value: "weapon", label: "Weapons" },
  { value: "armor", label: "Armor" },
  { value: "consumable", label: "Consumables" },
  { value: "quest", label: "Quest" },
  { value: "misc", label: "Misc" },
];

/**
 * Sort option labels
 */
const SORT_OPTIONS: { value: ItemSortOption; label: string }[] = [
  { value: "name", label: "Name" },
  { value: "rarity", label: "Rarity" },
  { value: "value", label: "Value" },
  { value: "type", label: "Type" },
];

/**
 * InventoryFilterBar - Category filter chips and sort options
 *
 * Provides filtering by item type and sorting controls for the inventory grid.
 */
export function InventoryFilterBar({
  activeFilter,
  onFilterChange,
  sortBy,
  onSortChange,
  className,
}: InventoryFilterBarProps) {
  return (
    <div className={cn("space-y-2", className)}>
      {/* Category filter chips */}
      <div className="flex flex-wrap gap-1">
        {FILTER_CHIPS.map((chip) => (
          <button
            key={chip.value}
            type="button"
            onClick={() => onFilterChange(chip.value)}
            className={cn(
              "px-2 py-0.5 text-[10px] font-pixel uppercase transition-colors",
              "border-2 rounded-none",
              activeFilter === chip.value
                ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10"
                : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Sort selector */}
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-pixel text-[var(--foreground-muted)]">Sort:</span>
        <select
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as ItemSortOption)}
          className={cn(
            "text-[10px] font-pixel bg-transparent",
            "border border-[var(--foreground-muted)]/30 rounded-none",
            "text-[var(--foreground-secondary)] px-1 py-0.5",
            "focus:outline-none focus:border-[var(--accent)]"
          )}
        >
          {SORT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
