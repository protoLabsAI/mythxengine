"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { PixelWindow } from "@/components/fantasy";
import { GameMenuLayout, PageHeader } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  WorldCard,
  WorldCardSkeleton,
  WorldFilters,
  WorldCardActions,
  CreateWorldDialog,
  type WorldCardProps,
  type WorldFiltersState,
} from "@/components/world-library";
import { flags } from "@/lib/flags";

/**
 * Zod schema for API response validation
 */
const WorldApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  genre: z.string().optional(),
  tier: z.string().optional(),
  sessionsCount: z.number().optional(),
  author: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

const WorldsResponseSchema = z.object({
  worlds: z.array(WorldApiSchema),
});

/**
 * WorldsClient - World Map / Selection Screen
 *
 * Retro game-style world selection screen.
 * Uses GameMenuLayout for viewport constraints.
 *
 * Layout:
 * ```
 * ┌──────────────────────────────────────────┐
 * │  WORLD MAP                               │
 * ├──────────────────────────────────────────┤
 * │                                          │
 * │  [FANTASY]  [SCI-FI]  [HORROR]  [ALL]   │
 * │                                          │
 * │  ┌────────┐ ┌────────┐ ┌────────┐       │
 * │  │Dragon's│ │Starship│ │Castle  │       │
 * │  │ Lair   │ │ Omega  │ │Siege   │       │
 * │  └────────┘ └────────┘ └────────┘       │
 * │                                          │
 * │  [CREATE NEW WORLD]                      │
 * └──────────────────────────────────────────┘
 * ```
 */
export default function WorldsClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [worlds, setWorlds] = useState<WorldCardProps[]>([]);
  const [filters, setFilters] = useState<WorldFiltersState>({
    search: "",
    genre: null,
    tier: null,
    sortBy: "name",
  });
  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  // Fetch worlds from API. Extracted so action callbacks (Create,
  // Duplicate, Delete) can refetch the grid after a mutation.
  const fetchWorlds = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/worlds", { signal });
      if (!response.ok) {
        console.error("[Worlds] API error:", response.status, response.statusText);
        return;
      }
      const json = await response.json();
      const result = WorldsResponseSchema.safeParse(json);
      if (!result.success) {
        console.error("[Worlds] Validation failed:", result.error.issues);
        return;
      }
      if (!signal?.aborted) {
        const worldCards: WorldCardProps[] = result.data.worlds.map((w) => ({
          id: w.id,
          name: w.name,
          description: w.description,
          genre: (w.genre as WorldCardProps["genre"]) ?? "fantasy",
          tier: (w.tier as WorldCardProps["tier"]) ?? "community",
          sessionsCount: w.sessionsCount ?? 0,
          author: w.author ?? "Unknown",
          tags: w.tags ?? [],
        }));
        setWorlds(worldCards);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      console.error("[Worlds] Failed to fetch worlds:", err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchWorlds(controller.signal);
    return () => controller.abort();
  }, [fetchWorlds]);

  const handleCreated = useCallback(
    (worldId: string) => {
      // Jump straight into the new world's browser so the user can start
      // adding entities immediately. The grid will refetch on next mount.
      setCreateDialogOpen(false);
      router.push(`/world/${worldId}`);
    },
    [router]
  );

  const handleMutated = useCallback(() => {
    void fetchWorlds();
  }, [fetchWorlds]);

  // Filter and sort worlds
  const filteredWorlds = useMemo(() => {
    let result = [...worlds];

    // Search filter
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      result = result.filter(
        (w) =>
          w.name.toLowerCase().includes(searchLower) ||
          w.description?.toLowerCase().includes(searchLower) ||
          w.tags?.some((t) => t.toLowerCase().includes(searchLower))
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
      case "sessions":
        result.sort((a, b) => (b.sessionsCount ?? 0) - (a.sessionsCount ?? 0));
        break;
      case "recent":
        result.reverse();
        break;
    }

    return result;
  }, [worlds, filters]);

  return (
    <GameMenuLayout preset="retro" frameVariant="simple" screenEffect="none">
      <div className="h-full flex flex-col overflow-hidden">
        <PageHeader
          title="WORLD MAP"
          icon="ui-globe"
          nav={[
            { label: "MENU", href: "/" },
            { label: "PLAY", href: "/play" },
            { label: "STATUS", href: "/dashboard" },
          ]}
        />

        {/* Main Content */}
        <ScrollArea
          variant="pixel"
          className="flex-1 p-4 flex flex-col"
          style={{ gap: "var(--spacing-3, 24px)" }}
        >
          {/* Create World CTA */}
          <PixelWindow title="WORLD FORGE" variant="default">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1">
                <p className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                  {flags.worldGen
                    ? "Generate a complete world with AI, or start with an empty pack and author it by hand."
                    : "Start with an empty pack and author it by hand."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <PixelMotion
                  as="button"
                  type="button"
                  onClick={() => setCreateDialogOpen(true)}
                  steps={4}
                  duration="fast"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className={cn(
                    "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                    "bg-(--surface) text-(--foreground)",
                    "border-2 border-(--foreground-muted)/40",
                    "hover:border-(--primary)/60",
                    "inline-flex items-center gap-2"
                  )}
                >
                  <Icon name="ui-plus" size="xs" aria-hidden />
                  New Empty World
                </PixelMotion>
                {flags.worldGen && (
                  <Link href="/generate">
                    <PixelMotion
                      as="button"
                      steps={4}
                      duration="fast"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className={cn(
                        "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                        "bg-[var(--primary)] text-[var(--primary-foreground)]",
                        "border-2 border-[var(--primary)]",
                        "inline-flex items-center gap-2"
                      )}
                    >
                      <Icon name="ui-star" size="xs" aria-hidden />
                      Generate World
                    </PixelMotion>
                  </Link>
                )}
              </div>
            </div>
          </PixelWindow>

          {/* Filters */}
          <WorldFilters filters={filters} onFiltersChange={setFilters} />

          {/* Results count */}
          <div className="flex items-center justify-between">
            <p className="font-pixel text-[10px] text-[var(--foreground-muted)]">
              {loading
                ? "Loading..."
                : `${filteredWorlds.length} world${filteredWorlds.length !== 1 ? "s" : ""} found`}
            </p>
          </div>

          {/* Worlds Grid */}
          <div className="flex-1 min-h-0">
            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <WorldCardSkeleton key={i} />
                ))}
              </div>
            ) : filteredWorlds.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredWorlds.map((world) => (
                  <WorldCard
                    key={world.id}
                    {...world}
                    actions={
                      <WorldCardActions
                        worldId={world.id}
                        worldName={world.name}
                        onMutated={handleMutated}
                      />
                    }
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                onClearFilters={() =>
                  setFilters({ search: "", genre: null, tier: null, sortBy: "name" })
                }
              />
            )}
          </div>
        </ScrollArea>
      </div>

      <CreateWorldDialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onCreated={handleCreated}
      />
    </GameMenuLayout>
  );
}

/**
 * Empty state component
 */
function EmptyState({ onClearFilters }: { onClearFilters: () => void }) {
  return (
    <PixelWindow variant="simple" className="text-center">
      <Icon name="ui-search" size="lg" className="mx-auto mb-3 text-[var(--foreground-muted)]/50" />
      <p className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)] mb-4">
        No worlds match your filters
      </p>
      <button
        type="button"
        onClick={onClearFilters}
        className="font-pixel text-[10px] text-[var(--primary)] hover:underline"
      >
        Clear filters
      </button>
    </PixelWindow>
  );
}
