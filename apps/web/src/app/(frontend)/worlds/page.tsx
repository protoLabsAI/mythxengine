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

/**
 * Mock world data
 */
const MOCK_WORLDS: WorldCardProps[] = [
  {
    id: "fantasy-realms",
    name: "Fantasy Realms",
    description: "A classic high fantasy setting with elves, dwarves, and ancient magic. Perfect for heroic adventures and epic quests.",
    genre: "fantasy",
    tier: "starter",
    sessionsCount: 156,
    author: "Official",
    tags: ["swords", "magic", "dragons", "quests"],
  },
  {
    id: "scifi-frontier",
    name: "Sci-Fi Frontier",
    description: "Explore the far reaches of space in this futuristic setting. Aliens, technology, and cosmic mysteries await.",
    genre: "scifi",
    tier: "starter",
    sessionsCount: 89,
    author: "Official",
    tags: ["space", "aliens", "tech", "exploration"],
  },
  {
    id: "gothic-horror",
    name: "Gothic Horror",
    description: "Victorian-era horror with vampires, werewolves, and things that go bump in the night.",
    genre: "horror",
    tier: "community",
    sessionsCount: 42,
    author: "NightTerror",
    tags: ["vampires", "gothic", "mystery", "dark"],
  },
  {
    id: "cyberpunk-2150",
    name: "Cyberpunk 2150",
    description: "Neon-lit streets, corporate espionage, and chrome-enhanced hackers in a dystopian future.",
    genre: "scifi",
    tier: "community",
    sessionsCount: 67,
    author: "NeonRunner",
    tags: ["cyberpunk", "hacking", "corporations", "noir"],
  },
  {
    id: "paranoia-alpha",
    name: "Alpha Complex",
    description: "Trust the Computer. The Computer is your friend. Report all traitors immediately.",
    genre: "paranoia",
    tier: "premium",
    sessionsCount: 31,
    author: "Official",
    tags: ["dystopia", "humor", "clones", "mutations"],
  },
  {
    id: "dungeon-delve",
    name: "The Endless Dungeon",
    description: "Classic dungeon crawling with deadly traps, fearsome monsters, and legendary treasures.",
    genre: "dungeon",
    tier: "community",
    sessionsCount: 124,
    author: "DungeonMaster42",
    tags: ["dungeon", "traps", "loot", "exploration"],
  },
  {
    id: "dark-fantasy",
    name: "Shadows of Eldoria",
    description: "A grim dark fantasy world where hope is rare and danger lurks in every shadow.",
    genre: "fantasy",
    tier: "community",
    sessionsCount: 53,
    author: "GrimTales",
    tags: ["dark fantasy", "gritty", "survival", "magic"],
  },
  {
    id: "space-western",
    name: "Frontier Stars",
    description: "The wild west meets space opera. Bounty hunters, smugglers, and frontier justice among the stars.",
    genre: "scifi",
    tier: "community",
    sessionsCount: 38,
    author: "StarRanger",
    tags: ["western", "space", "bounty", "frontier"],
  },
];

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

  // Simulate API fetch
  useEffect(() => {
    const fetchWorlds = async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      setWorlds(MOCK_WORLDS);
      setLoading(false);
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
