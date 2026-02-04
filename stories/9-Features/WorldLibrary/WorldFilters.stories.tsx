import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  WorldFilters,
  type WorldFiltersState,
} from "@/components/world-library/WorldFilters";

/**
 * WorldFilters provides search and filter controls for the world library.
 * Includes search input, genre filter, tier filter, and sort options.
 */
const meta: Meta<typeof WorldFilters> = {
  title: "9 Features/WorldLibrary/WorldFilters",
  component: WorldFilters,
  parameters: {
    layout: "padded",
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: "600px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof WorldFilters>;

/**
 * Default initial state
 */
const defaultFilters: WorldFiltersState = {
  search: "",
  genre: null,
  tier: null,
  sortBy: "name",
};

/**
 * Interactive wrapper for filter state
 */
function FilterWrapper({
  initialFilters = defaultFilters,
}: {
  initialFilters?: WorldFiltersState;
}) {
  const [filters, setFilters] = useState<WorldFiltersState>(initialFilters);

  return (
    <div className="space-y-4">
      <WorldFilters filters={filters} onFiltersChange={setFilters} />
      <div className="p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none">
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mb-2">
          Current State:
        </p>
        <pre className="text-xs text-[var(--foreground-secondary)]">
          {JSON.stringify(filters, null, 2)}
        </pre>
      </div>
    </div>
  );
}

/**
 * Default empty state - ready for user input
 */
export const Default: Story = {
  render: () => <FilterWrapper />,
};

/**
 * With search term entered
 */
export const WithSearch: Story = {
  render: () => (
    <FilterWrapper
      initialFilters={{
        ...defaultFilters,
        search: "fantasy",
      }}
    />
  ),
};

/**
 * With genre filter active
 */
export const WithGenreFilter: Story = {
  render: () => (
    <FilterWrapper
      initialFilters={{
        ...defaultFilters,
        genre: "fantasy",
      }}
    />
  ),
};

/**
 * With tier filter active
 */
export const WithTierFilter: Story = {
  render: () => (
    <FilterWrapper
      initialFilters={{
        ...defaultFilters,
        tier: "starter",
      }}
    />
  ),
};

/**
 * With sort changed
 */
export const SortedByPopular: Story = {
  render: () => (
    <FilterWrapper
      initialFilters={{
        ...defaultFilters,
        sortBy: "sessions",
      }}
    />
  ),
};

/**
 * Multiple filters active
 */
export const MultipleFilters: Story = {
  render: () => (
    <FilterWrapper
      initialFilters={{
        search: "dark",
        genre: "horror",
        tier: "premium",
        sortBy: "recent",
      }}
    />
  ),
};

/**
 * Limited genres (e.g., for a themed section)
 */
export const LimitedGenres: Story = {
  render: () => {
    const [filters, setFilters] = useState<WorldFiltersState>(defaultFilters);
    return (
      <WorldFilters
        filters={filters}
        onFiltersChange={setFilters}
        genres={["fantasy", "scifi"]}
      />
    );
  },
};

/**
 * Combined with WorldCard grid (typical usage)
 */
export const WithResults: Story = {
  render: () => {
    const [filters, setFilters] = useState<WorldFiltersState>({
      search: "dark",
      genre: "fantasy",
      tier: null,
      sortBy: "name",
    });

    // Mock filtered results
    const mockWorlds = [
      { id: "w1", name: "Darkwood Chronicles", genre: "fantasy", tier: "starter" as const },
      { id: "w2", name: "Dark Realms", genre: "fantasy", tier: "community" as const },
    ];

    return (
      <div className="space-y-6" style={{ maxWidth: "680px" }}>
        <WorldFilters filters={filters} onFiltersChange={setFilters} />

        <div className="border-t-2 border-[var(--foreground-muted)]/30 pt-4">
          <p className="font-pixel text-xs text-[var(--foreground-muted)] mb-4">
            {mockWorlds.length} results for &quot;{filters.search}&quot;
          </p>
          <div className="grid grid-cols-2 gap-4">
            {mockWorlds.map((world) => (
              <div
                key={world.id}
                className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none"
              >
                <p className="font-pixel text-sm text-[var(--foreground)]">
                  {world.name}
                </p>
                <p className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                  {world.genre} / {world.tier}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  },
  parameters: {
    layout: "padded",
  },
};
