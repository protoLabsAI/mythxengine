"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import {
  WorldCard,
  WorldCardSkeleton,
  WorldFilters,
  type WorldCardProps,
  type WorldFiltersState,
} from "@/components/world-library";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

interface WorldApiResponse {
  id: string;
  name: string;
  description?: string;
  genre?: string;
  tier?: string;
  sessionsCount?: number;
  author?: string;
  tags?: string[];
}

/**
 * WorldsPage - World pack library browser
 *
 * Features:
 * - Search and filter worlds
 * - Browse by genre, tier
 * - Sort by name, popularity, recency
 */
export default function WorldsPage() {
  const [loading, setLoading] = useState(true);
  const [worlds, setWorlds] = useState<WorldCardProps[]>([]);
  const [filters, setFilters] = useState<WorldFiltersState>({
    search: "",
    genre: null,
    tier: null,
    sortBy: "name",
  });

  // Fetch worlds from API
  useEffect(() => {
    const fetchWorlds = async () => {
      try {
        const response = await fetch("/api/worlds");
        if (response.ok) {
          const data = await response.json();
          const worldCards: WorldCardProps[] = ((data.worlds ?? []) as WorldApiResponse[]).map((w) => ({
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
        console.error("Failed to fetch worlds:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchWorlds();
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
        // In a real app, sort by date
        result.reverse();
        break;
    }

    return result;
  }, [worlds, filters]);

  return (
    <main className="min-h-screen bg-[var(--background)]">
      {/* Header */}
      <header
        className={cn(
          "px-6 py-4",
          "border-b-2 border-[var(--foreground-muted)]/30",
          "bg-[var(--surface)]"
        )}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Icon name="ui-globe" size="md" className="text-[var(--primary)]" />
            <h1 className="font-pixel text-lg text-[var(--foreground)]">World Library</h1>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/play"
              className="font-pixel text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              Play
            </Link>
            <Link
              href="/dashboard"
              className="font-pixel text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              Dashboard
            </Link>
          </nav>
        </div>
      </header>

      {/* Main content */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Create CTA */}
        <section className={cn(pixelSurface, "rounded-none p-6")}>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <h2 className="font-pixel text-sm text-[var(--foreground)] mb-1">
                Create Your Own World
              </h2>
              <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
                Use AI to generate a unique world pack for your campaigns
              </p>
            </div>
            <Link href="/generate">
              <PixelMotion
                as="button"
                steps={4}
                duration="fast"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className={cn(
                  "px-4 py-2 font-pixel text-xs",
                  "bg-[var(--primary)] text-[var(--primary-foreground)]",
                  "border-2 border-[var(--primary)]",
                  "rounded-none",
                  "inline-flex items-center gap-2"
                )}
              >
                <Icon name="ui-star" size="xs" aria-hidden />
                Generate World
              </PixelMotion>
            </Link>
          </div>
        </section>

        {/* Filters */}
        <WorldFilters
          filters={filters}
          onFiltersChange={setFilters}
        />

        {/* Results header */}
        <div className="flex items-center justify-between">
          <p className="font-pixel text-xs text-[var(--foreground-muted)]">
            {loading ? "Loading..." : `${filteredWorlds.length} world${filteredWorlds.length !== 1 ? "s" : ""} found`}
          </p>
        </div>

        {/* Worlds grid */}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <WorldCardSkeleton key={i} />
            ))}
          </div>
        ) : filteredWorlds.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredWorlds.map((world) => (
              <WorldCard key={world.id} {...world} />
            ))}
          </div>
        ) : (
          <div className={cn(pixelSurface, "rounded-none p-8 text-center")}>
            <Icon
              name="ui-search"
              size="lg"
              className="mx-auto mb-3 text-[var(--foreground-muted)]/50"
            />
            <p className="font-pixel text-sm text-[var(--foreground-muted)]">
              No worlds match your filters
            </p>
            <button
              type="button"
              onClick={() =>
                setFilters({ search: "", genre: null, tier: null, sortBy: "name" })
              }
              className="mt-4 font-pixel text-xs text-[var(--primary)] hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
