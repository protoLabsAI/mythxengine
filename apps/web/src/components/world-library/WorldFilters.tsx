"use client";

import { useState, useCallback } from "react";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { getGenreIconId } from "@rpg-mcp/mythx-theme/icons";
import { cn } from "@/lib/utils";
import type { WorldTier } from "./WorldCard";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Filter state
 */
export interface WorldFiltersState {
  search: string;
  genre: string | null;
  tier: WorldTier | null;
  sortBy: "name" | "sessions" | "recent";
}

/**
 * Props for WorldFilters component
 */
export interface WorldFiltersProps {
  /** Current filter state */
  filters: WorldFiltersState;
  /** Callback when filters change */
  onFiltersChange: (filters: WorldFiltersState) => void;
  /** Available genres */
  genres?: string[];
  /** Additional CSS classes */
  className?: string;
}

/**
 * Genre options with icons
 */
const GENRE_OPTIONS = [
  { id: "fantasy", label: "Fantasy" },
  { id: "scifi", label: "Sci-Fi" },
  { id: "horror", label: "Horror" },
  { id: "paranoia", label: "Paranoia" },
  { id: "dungeon", label: "Dungeon" },
];

/**
 * Tier options
 */
const TIER_OPTIONS: { id: WorldTier; label: string }[] = [
  { id: "starter", label: "Starter" },
  { id: "community", label: "Community" },
  { id: "premium", label: "Premium" },
  { id: "custom", label: "Custom" },
];

/**
 * Sort options
 */
const SORT_OPTIONS: { id: WorldFiltersState["sortBy"]; label: string }[] = [
  { id: "name", label: "Name" },
  { id: "sessions", label: "Popular" },
  { id: "recent", label: "Recent" },
];

/**
 * WorldFilters - Search and filter controls for world library
 *
 * @example
 * ```tsx
 * <WorldFilters
 *   filters={filters}
 *   onFiltersChange={setFilters}
 * />
 * ```
 */
export function WorldFilters({
  filters,
  onFiltersChange,
  genres = GENRE_OPTIONS.map((g) => g.id),
  className,
}: WorldFiltersProps) {
  const [expanded, setExpanded] = useState(false);

  const handleSearchChange = useCallback(
    (search: string) => {
      onFiltersChange({ ...filters, search });
    },
    [filters, onFiltersChange]
  );

  const handleGenreChange = useCallback(
    (genre: string | null) => {
      onFiltersChange({ ...filters, genre });
    },
    [filters, onFiltersChange]
  );

  const handleTierChange = useCallback(
    (tier: WorldTier | null) => {
      onFiltersChange({ ...filters, tier });
    },
    [filters, onFiltersChange]
  );

  const handleSortChange = useCallback(
    (sortBy: WorldFiltersState["sortBy"]) => {
      onFiltersChange({ ...filters, sortBy });
    },
    [filters, onFiltersChange]
  );

  const handleReset = useCallback(() => {
    onFiltersChange({
      search: "",
      genre: null,
      tier: null,
      sortBy: "name",
    });
  }, [onFiltersChange]);

  // Default sort is "name" - consider filters active if sort differs
  const DEFAULT_SORT = "name" as const;
  const hasActiveFilters = filters.search || filters.genre || filters.tier || filters.sortBy !== DEFAULT_SORT;

  return (
    <div className={cn("space-y-4", className)}>
      {/* Search bar */}
      <div className={cn(pixelSurface, "rounded-none overflow-hidden flex items-stretch")}>
        <div className="flex items-center px-3 border-r-2 border-[var(--foreground-muted)]/30">
          <Icon name="ui-search" size="sm" className="text-[var(--foreground-muted)]" aria-hidden />
        </div>
        <input
          type="text"
          value={filters.search}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Search worlds..."
          className={cn(
            "flex-1 px-4 py-3",
            "bg-transparent",
            "text-[var(--foreground)] placeholder-[var(--foreground-muted)]",
            "font-pixel text-sm",
            "focus:outline-none",
            "min-h-[44px]"
          )}
          aria-label="Search worlds"
        />
        {filters.search && (
          <button
            type="button"
            onClick={() => handleSearchChange("")}
            className="px-3 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            aria-label="Clear search"
          >
            <Icon name="ui-close" size="sm" />
          </button>
        )}
      </div>

      {/* Filter toggle */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="font-pixel text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)] flex items-center gap-2"
        >
          <Icon name="ui-settings" size="xs" />
          {expanded ? "Hide filters" : "Show filters"}
          {hasActiveFilters && (
            <span className="w-2 h-2 bg-[var(--primary)] rounded-none" />
          )}
        </button>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleReset}
            className="font-pixel text-xs text-[var(--destructive)] hover:underline"
          >
            Reset
          </button>
        )}
      </div>

      {/* Expanded filters */}
      {expanded && (
        <div className={cn(pixelSurface, "rounded-none p-4 space-y-4")}>
          {/* Genre filter */}
          <div>
            <label className="block font-pixel text-[10px] text-[var(--foreground-muted)] mb-2">
              Genre
            </label>
            <div className="flex flex-wrap gap-2">
              {GENRE_OPTIONS.filter((g) => genres.includes(g.id)).map((genre) => {
                const isActive = filters.genre === genre.id;
                return (
                  <PixelMotion
                    key={genre.id}
                    as="button"
                    type="button"
                    steps={4}
                    duration="fast"
                    onClick={() => handleGenreChange(isActive ? null : genre.id)}
                    className={cn(
                      "px-3 py-2 rounded-none border-2 font-pixel text-[10px]",
                      "inline-flex items-center gap-1.5",
                      "transition-none",
                      isActive
                        ? "bg-[var(--primary)]/20 border-[var(--primary)] text-[var(--primary)]"
                        : "bg-transparent border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--foreground-muted)]/50"
                    )}
                  >
                    <Icon name={getGenreIconId(genre.id)} size="xs" aria-hidden />
                    {genre.label}
                  </PixelMotion>
                );
              })}
            </div>
          </div>

          {/* Tier filter */}
          <div>
            <label className="block font-pixel text-[10px] text-[var(--foreground-muted)] mb-2">
              Tier
            </label>
            <div className="flex flex-wrap gap-2">
              {TIER_OPTIONS.map((tier) => {
                const isActive = filters.tier === tier.id;
                return (
                  <PixelMotion
                    key={tier.id}
                    as="button"
                    type="button"
                    steps={4}
                    duration="fast"
                    onClick={() => handleTierChange(isActive ? null : tier.id)}
                    className={cn(
                      "px-3 py-2 rounded-none border-2 font-pixel text-[10px]",
                      "transition-none",
                      isActive
                        ? "bg-[var(--primary)]/20 border-[var(--primary)] text-[var(--primary)]"
                        : "bg-transparent border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--foreground-muted)]/50"
                    )}
                  >
                    {tier.label}
                  </PixelMotion>
                );
              })}
            </div>
          </div>

          {/* Sort */}
          <div>
            <label className="block font-pixel text-[10px] text-[var(--foreground-muted)] mb-2">
              Sort by
            </label>
            <div className="flex flex-wrap gap-2">
              {SORT_OPTIONS.map((sort) => {
                const isActive = filters.sortBy === sort.id;
                return (
                  <PixelMotion
                    key={sort.id}
                    as="button"
                    type="button"
                    steps={4}
                    duration="fast"
                    onClick={() => handleSortChange(sort.id)}
                    className={cn(
                      "px-3 py-2 rounded-none border-2 font-pixel text-[10px]",
                      "transition-none",
                      isActive
                        ? "bg-[var(--primary)]/20 border-[var(--primary)] text-[var(--primary)]"
                        : "bg-transparent border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--foreground-muted)]/50"
                    )}
                  >
                    {sort.label}
                  </PixelMotion>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
