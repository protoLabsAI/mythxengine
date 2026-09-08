"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { z } from "zod";
import { PixelButton } from "@mythxengine/glyphkit/motion";
import { Icon } from "@mythxengine/glyphkit";
import { getGenreIconId } from "@mythxengine/glyphkit/icons";
import { cn } from "@/lib/utils";
import { flags } from "@/lib/flags";
import { pixelSurface, typo } from "@/lib/styles";
import {
  WorldFilters,
  WorldCardSkeleton,
  type WorldFiltersState,
} from "@/components/world-library";
import type { WorldData } from "./types";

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

function ForgeLink({ card = false }: { card?: boolean }) {
  return (
    <Link
      href="/generate"
      aria-label="Create a world in the Forge"
      className={cn(
        "font-pixel rounded-none border-2 border-(--primary) text-center",
        "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--accent)",
        card
          ? "flex min-h-44 flex-col items-center justify-center gap-3 p-6 border-dashed bg-(--primary)/5 text-(--primary) hover:bg-(--primary)/15"
          : "inline-flex items-center justify-center gap-2 px-5 py-3 bg-(--primary) text-(--primary-foreground) hover:brightness-110"
      )}
    >
      <Icon name="ui-plus" size={card ? "lg" : "sm"} aria-hidden />
      <span className="text-[length:var(--typo-heading)]">Create a world</span>
      {card && (
        <span className={cn(typo.body, "text-(--foreground-secondary)")}>Open the Forge</span>
      )}
    </Link>
  );
}

/**
 * Selectable World Card — pixel-banner styled tile with genre image
 * placeholder, name, tier, and description. Sized to give the world
 * art top billing once it's wired up; falls back to a centered genre
 * icon on the placeholder until the API exposes a banner URL.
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
        "rounded-none w-full text-left flex flex-col overflow-hidden",
        "cursor-pointer transition-none",
        "hover:border-(--primary)/50",
        selected && "ring-2 ring-(--accent) border-(--accent)"
      )}
    >
      {/* Banner — image placeholder for now; swap to <img> once
          /api/worlds returns a banner/scene URL. The aspect-[2/1]
          shape gives every world the same visual weight in the
          grid. */}
      <div
        className={cn(
          "w-full aspect-[2/1] flex items-center justify-center",
          "bg-(--surface-elevated) border-b-2",
          selected ? "border-(--accent)" : "border-(--foreground-muted)/20"
        )}
      >
        <Icon
          name={genreIconId}
          size="lg"
          className={cn("opacity-60", selected ? "text-(--accent)" : "text-(--primary)")}
        />
      </div>

      <div className="p-3 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground) truncate">
            {world.name}
          </h3>
          {world.tier && (
            <span
              className={cn(
                typo.secondary,
                "px-1.5 py-0.5 rounded-none border flex-shrink-0",
                "bg-(--info)/20 text-(--info) border-current/30"
              )}
            >
              {world.tier.toUpperCase()}
            </span>
          )}
        </div>

        {world.description && (
          <p className={cn(typo.body, "text-(--foreground-secondary) line-clamp-2")}>
            {world.description}
          </p>
        )}

        {selected && (
          <div className="flex items-center gap-1 mt-1 font-pixel text-[10px] text-(--accent)">
            <Icon name="ui-check" size="xs" aria-hidden />
            <span>Selected</span>
          </div>
        )}
      </div>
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
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Compact header — search + filters on one line, counter
          inline next to them. Drops the standalone "select a
          world pack" description (already covered by the step
          title in the wizard chrome) so the cards get the
          vertical real-estate. */}
      {(loading || error || worlds.length > 0) && (
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[12rem]">
            <WorldFilters filters={filters} onFiltersChange={setFilters} />
          </div>
          <p className="font-pixel text-[10px] text-(--foreground-muted) shrink-0 whitespace-nowrap">
            {loading
              ? "Loading..."
              : `${filteredWorlds.length} world${filteredWorlds.length !== 1 ? "s" : ""}`}
          </p>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className={cn(pixelSurface, "rounded-none p-6 text-center")}>
          <Icon name="ui-close" size="lg" className="mx-auto mb-3 text-(--destructive)" />
          <p className="font-pixel text-[length:var(--typo-heading)] text-(--destructive) mb-4">
            {error}
          </p>
          <PixelButton
            onClick={handleRetry}
            className={cn(
              "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <WorldCardSkeleton key={i} />
          ))}
        </div>
      )}

      {/* Worlds grid */}
      {!loading && !error && filteredWorlds.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredWorlds.map((world) => (
            <SelectableWorldCard
              key={world.id}
              world={world}
              selected={world.id === selectedWorldId}
              onClick={() => onSelect(world.id, world.name)}
            />
          ))}
          {flags.worldGen && <ForgeLink card />}
        </div>
      )}

      {/* First-world creation is distinct from an empty search result. */}
      {!loading && !error && worlds.length === 0 && (
        <div className={cn(pixelSurface, "rounded-none p-8 text-center")}>
          <h3 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground)">
            No worlds yet
          </h3>
          <p className={cn(typo.body, "mt-3 mb-5 text-(--foreground-secondary)")}>
            {flags.worldGen
              ? "Create your first world in the Forge, then begin your adventure."
              : "No worlds are available to play yet."}
          </p>
          {flags.worldGen && <ForgeLink />}
        </div>
      )}

      {/* Filtered empty state */}
      {!loading && !error && worlds.length > 0 && filteredWorlds.length === 0 && (
        <div className={cn(pixelSurface, "rounded-none p-8 text-center")}>
          <Icon name="ui-search" size="lg" className="mx-auto mb-3 text-(--foreground-muted)/50" />
          <p className="font-pixel text-[length:var(--typo-heading)] text-(--foreground-muted)">
            No worlds match your filters
          </p>
          <button
            type="button"
            onClick={() => setFilters({ search: "", genre: null, tier: null, sortBy: "name" })}
            className="mt-4 font-pixel text-[length:var(--typo-body)] text-(--primary) hover:underline"
          >
            Clear filters
          </button>
          {flags.worldGen && (
            <div className="mt-5">
              <ForgeLink />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
