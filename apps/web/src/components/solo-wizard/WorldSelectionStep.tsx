"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { z } from "zod";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { getGenreIconId } from "@rpg-mcp/mythx-theme/icons";
import { cn } from "@/lib/utils";
import {
  WorldFilters,
  WorldCardSkeleton,
  type WorldFiltersState,
} from "@/components/world-library";
import type { WorldData } from "./types";

/**
 * Pixel-perfect container styles
 */
const pixelSurface = "bg-(--surface) border-2 border-(--foreground-muted)/30";

/**
 * API response validation schema
 */
const WorldApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  genre: z.string().optional(),
  tier: z.string().optional(),
});

const WorldsResponseSchema = z.object({
  worlds: z.array(WorldApiSchema),
});

/**
 * Props for WorldSelectionStep component
 */
export interface WorldSelectionStepProps {
  /** Currently selected world ID */
  selectedWorldId: string | null;
  /** Callback when a world is selected */
  onSelect: (worldId: string, worldName: string) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Selectable World Card component for the wizard
 */
function SelectableWorldCard({
  world,
  selected,
  onClick,
}: {
  world: WorldData;
  selected: boolean;
  onClick: () => void;
}) {
  const genreIconId = getGenreIconId(world.genre);

  return (
    <PixelButton
      onClick={onClick}
      className={cn(
        pixelSurface,
        "rounded-none p-4 w-full text-left",
        "cursor-pointer transition-none",
        "hover:border-(--primary)/50",
        selected && "ring-2 ring-(--accent) border-(--accent)"
      )}
    >
      {/* Header */}
      <div className="flex items-start gap-3 mb-2">
        {/* Genre icon */}
        <div
          className={cn(
            "w-10 h-10 flex items-center justify-center flex-shrink-0",
            "bg-(--surface-elevated) border border-(--foreground-muted)/20",
            "rounded-none"
          )}
        >
          <Icon
            name={genreIconId}
            size="md"
            className={selected ? "text-(--accent)" : "text-(--primary)"}
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-pixel text-sm text-(--foreground) truncate">
              {world.name}
            </h3>
            {selected && (
              <Icon
                name="ui-check"
                size="xs"
                className="text-(--accent) flex-shrink-0"
                aria-label="Selected"
              />
            )}
          </div>

          {/* Tier badge */}
          {world.tier && (
            <span
              className={cn(
                "text-[8px] font-pixel px-2 py-0.5 rounded-none border",
                "bg-(--info)/20 text-(--info) border-current/30"
              )}
            >
              {world.tier.toUpperCase()}
            </span>
          )}
        </div>
      </div>

      {/* Description */}
      {world.description && (
        <p className="text-[10px] text-(--foreground-secondary) line-clamp-2">
          {world.description}
        </p>
      )}
    </PixelButton>
  );
}

/**
 * WorldSelectionStep - Step 1 of the solo wizard
 *
 * Browse, filter, and select a world pack to play in.
 *
 * @example
 * ```tsx
 * <WorldSelectionStep
 *   selectedWorldId={state.worldId}
 *   onSelect={(id, name) => dispatch({ type: "SELECT_WORLD", worldId: id, worldName: name })}
 * />
 * ```
 */
export function WorldSelectionStep({
  selectedWorldId,
  onSelect,
  className,
}: WorldSelectionStepProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [worlds, setWorlds] = useState<WorldData[]>([]);
  const [filters, setFilters] = useState<WorldFiltersState>({
    search: "",
    genre: null,
    tier: null,
    sortBy: "name",
  });

  // Fetch worlds from API
  useEffect(() => {
    const controller = new AbortController();

    const fetchWorlds = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch("/api/worlds", {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Failed to fetch worlds: ${response.statusText}`);
        }

        const json = await response.json();
        const result = WorldsResponseSchema.safeParse(json);

        if (!result.success) {
          console.error("[WorldSelection] Validation failed:", result.error.issues);
          throw new Error("Invalid response from server");
        }

        if (!controller.signal.aborted) {
          const worldData: WorldData[] = result.data.worlds.map((w) => ({
            id: w.id,
            name: w.name,
            description: w.description,
            genre: w.genre ?? "fantasy",
            tier: w.tier,
          }));
          setWorlds(worldData);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        console.error("[WorldSelection] Error:", err);
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Failed to load worlds");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchWorlds();

    return () => {
      controller.abort();
    };
  }, []);

  // Filter and sort worlds
  const filteredWorlds = useMemo(() => {
    let result = [...worlds];

    // Search filter
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      result = result.filter(
        (w) =>
          w.name.toLowerCase().includes(searchLower) ||
          w.description?.toLowerCase().includes(searchLower)
      );
    }

    // Genre filter
    if (filters.genre) {
      result = result.filter((w) => w.genre === filters.genre);
    }

    // Tier filter
    if (filters.tier) {
      result = result.filter((w) => w.tier === filters.tier);
    }

    // Sort
    switch (filters.sortBy) {
      case "name":
        result.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "recent":
        result.reverse();
        break;
    }

    return result;
  }, [worlds, filters]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    // Trigger re-fetch by updating a state
    setWorlds([]);
    // The useEffect will re-run
    window.location.reload();
  }, []);

  return (
    <div className={cn("space-y-6", className)}>
      {/* Header */}
      <div className="text-center">
        <h2 className="font-pixel text-lg text-(--foreground) mb-2">
          Choose Your World
        </h2>
        <p className="text-xs text-(--foreground-muted)">
          Select a world pack for your solo adventure
        </p>
      </div>

      {/* Filters */}
      <WorldFilters filters={filters} onFiltersChange={setFilters} />

      {/* Results count */}
      <div className="flex items-center justify-between">
        <p className="font-pixel text-xs text-(--foreground-muted)">
          {loading
            ? "Loading..."
            : `${filteredWorlds.length} world${filteredWorlds.length !== 1 ? "s" : ""} found`}
        </p>
      </div>

      {/* Error state */}
      {error && (
        <div className={cn(pixelSurface, "rounded-none p-6 text-center")}>
          <Icon
            name="ui-close"
            size="lg"
            className="mx-auto mb-3 text-(--destructive)"
          />
          <p className="font-pixel text-sm text-(--destructive) mb-4">
            {error}
          </p>
          <PixelButton
            onClick={handleRetry}
            className={cn(
              "px-4 py-2 font-pixel text-xs",
              "bg-(--primary) text-(--primary-foreground)",
              "border-2 border-(--primary)",
              "rounded-none"
            )}
          >
            Retry
          </PixelButton>
        </div>
      )}

      {/* Loading state */}
      {loading && !error && (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <WorldCardSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Worlds grid */}
      {!loading && !error && filteredWorlds.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {filteredWorlds.map((world) => (
            <SelectableWorldCard
              key={world.id}
              world={world}
              selected={world.id === selectedWorldId}
              onClick={() => onSelect(world.id, world.name)}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && filteredWorlds.length === 0 && (
        <div className={cn(pixelSurface, "rounded-none p-8 text-center")}>
          <Icon
            name="ui-search"
            size="lg"
            className="mx-auto mb-3 text-(--foreground-muted)/50"
          />
          <p className="font-pixel text-sm text-(--foreground-muted)">
            No worlds match your filters
          </p>
          <button
            type="button"
            onClick={() =>
              setFilters({ search: "", genre: null, tier: null, sortBy: "name" })
            }
            className="mt-4 font-pixel text-xs text-(--primary) hover:underline"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
