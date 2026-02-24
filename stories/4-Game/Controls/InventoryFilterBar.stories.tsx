import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { InventoryFilterBar, type ItemFilterCategory, type ItemSortOption } from "@/components/inventory/InventoryFilterBar";

/**
 * InventoryFilterBar — filter/sort controls for inventory screens.
 */
const meta: Meta<typeof InventoryFilterBar> = {
  title: "4 Game/Controls/InventoryFilterBar",
  component: InventoryFilterBar,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof InventoryFilterBar>;

export const Default: Story = {
  render: () => {
    const [filter, setFilter] = useState<ItemFilterCategory>("all");
    const [sort, setSort] = useState<ItemSortOption>("name");

    return (
      <div className="w-80">
        <InventoryFilterBar
          activeFilter={filter}
          onFilterChange={setFilter}
          sortBy={sort}
          onSortChange={setSort}
        />
        <div className="text-xs text-[var(--foreground-muted)] mt-2 text-center">
          Filter: {filter} | Sort: {sort}
        </div>
      </div>
    );
  },
};

export const WeaponsFilter: Story = {
  render: () => {
    const [filter, setFilter] = useState<ItemFilterCategory>("weapon");
    const [sort, setSort] = useState<ItemSortOption>("rarity");

    return (
      <div className="w-80">
        <InventoryFilterBar
          activeFilter={filter}
          onFilterChange={setFilter}
          sortBy={sort}
          onSortChange={setSort}
        />
      </div>
    );
  },
};
