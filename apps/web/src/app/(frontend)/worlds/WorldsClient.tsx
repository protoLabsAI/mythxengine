"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { isPaid } from "@mythxengine/license-kit/status";
import { cn } from "@/lib/utils";
import { PixelWindow } from "@/components/fantasy";
import { AppShell, AppBar } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useLicense } from "@/hooks/useLicense";
import { UpsellModal } from "@/components/license";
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
 * Schema for `/api/license/quota`. Validated at the boundary so a
 * malformed response (server-side bug, format change, MITM) falls
 * back to "no free slot" instead of crashing the gate logic.
 */
const QuotaSlotSchema = z.object({
  used: z.number(),
  free: z.number(),
  remaining: z.number(),
});
const QuotaResponseSchema = z.record(z.string(), QuotaSlotSchema);

/**
 * WorldsClient — world library page.
 *
 * Wrapped in AppShell + AppBar to match the universal 4:3 chrome
 * established in #296. AppBar carries the Home → Worlds breadcrumb
 * and the "New Empty" / "Generate" CTAs; the main panel hosts the
 * filters and worlds grid.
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
  const [upsellOpen, setUpsellOpen] = useState(false);
  const license = useLicense();
  // Free-tier quota: every install gets one custom-generated world
  // before the upsell takes over (see docs/license-system-spec.md §6).
  // `null` until the first fetch lands; we treat that as "no quota yet"
  // so the demo CTA appears only when we've confirmed there's a slot.
  const [generateQuotaRemaining, setGenerateQuotaRemaining] = useState<number | null>(null);
  const generationAllowed = isPaid(license) || (generateQuotaRemaining ?? 0) > 0;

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

  // Read the install's free-tier quota so we know whether to show the
  // Generate CTA to a demo user. Re-runs after a mutation (the demo's
  // first generation flips remaining from 1 → 0 and the CTA gates).
  const fetchQuota = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/license/quota", { signal });
      if (!response.ok) {
        // 5xx / 4xx → reset to the safe default (0) instead of leaving
        // a stale `1` in state. Without this, a post-mutation refresh
        // that fails leaves the Generate CTA enabled even though the
        // server already 402s on click.
        if (!signal?.aborted) setGenerateQuotaRemaining(0);
        return;
      }
      const json = await response.json();
      const result = QuotaResponseSchema.safeParse(json);
      if (!result.success) {
        console.warn("[Worlds] Quota response failed validation:", result.error.issues);
        if (!signal?.aborted) setGenerateQuotaRemaining(0);
        return;
      }
      if (!signal?.aborted) {
        setGenerateQuotaRemaining(result.data.generate_new_world?.remaining ?? 0);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      // Network failure → same safe default as a !ok response. The
      // Generate CTA gates by default; we only widen access when we
      // successfully confirm a free slot.
      if (!signal?.aborted) setGenerateQuotaRemaining(0);
      console.warn("[Worlds] Failed to read quota:", err);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchQuota(controller.signal);
    return () => controller.abort();
  }, [fetchQuota]);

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
    // Mutations can change quota state — most importantly, deleting
    // a quota-backed generated world refunds the slot. Refetch so the
    // Generate CTA stays in sync with server state.
    void fetchQuota();
  }, [fetchWorlds, fetchQuota]);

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
    <AppShell withSettings>
      <AppBar
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Worlds" }]}
        actions={
          <>
            <PixelMotion
              as="button"
              type="button"
              onClick={() => setCreateDialogOpen(true)}
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className={cn(
                "px-3 py-1.5 font-pixel text-[length:var(--typo-body)]",
                "bg-(--surface) text-(--foreground)",
                "border-2 border-(--foreground-muted)/40",
                "hover:border-(--primary)/60",
                "inline-flex items-center gap-1.5"
              )}
            >
              <Icon name="ui-plus" size="xs" aria-hidden />
              New Empty
            </PixelMotion>
            {flags.worldGen &&
              // Generate is gated behind the lifetime license. Demo
              // users see the same affordance, but click triggers the
              // UpsellModal instead of navigating. We render the same
              // visual element either way (a button) so the accessible
              // tree is consistent across modes — and so the upsell
              // surface is something the user is already pointing at
              // when they click.
              (generationAllowed ? (
                <Link href="/generate" className="inline-flex">
                  <PixelMotion
                    as="span"
                    steps={4}
                    duration="fast"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className={cn(
                      "px-3 py-1.5 font-pixel text-[length:var(--typo-body)]",
                      "bg-[var(--primary)] text-[var(--primary-foreground)]",
                      "border-2 border-[var(--primary)]",
                      "inline-flex items-center gap-1.5"
                    )}
                  >
                    <Icon name="ui-star" size="xs" aria-hidden />
                    Generate
                  </PixelMotion>
                </Link>
              ) : (
                <PixelMotion
                  as="button"
                  type="button"
                  onClick={() => setUpsellOpen(true)}
                  steps={4}
                  duration="fast"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  aria-label="Generate world (paid feature)"
                  className={cn(
                    "px-3 py-1.5 font-pixel text-[length:var(--typo-body)]",
                    "bg-[var(--primary)]/40 text-[var(--primary-foreground)]",
                    "border-2 border-[var(--primary)]/60",
                    "inline-flex items-center gap-1.5"
                  )}
                >
                  <Icon name="ui-star" size="xs" aria-hidden />
                  Generate · Pro
                </PixelMotion>
              ))}
          </>
        }
      />
      {/* Main workspace — filters + grid fill the remaining frame.
          Keeps the body free of redundant chrome (no PageHeader, no
          WORLD FORGE PixelWindow) so the worlds grid is the dominant
          visual element. */}
      <main className="flex-1 min-h-0 overflow-hidden">
        <ScrollArea variant="pixel" className="h-full p-4 flex flex-col gap-4">
          <WorldFilters filters={filters} onFiltersChange={setFilters} />

          <div className="flex items-center justify-between">
            <p className="font-pixel text-[10px] text-[var(--foreground-muted)]">
              {loading
                ? "Loading..."
                : `${filteredWorlds.length} world${filteredWorlds.length !== 1 ? "s" : ""} found`}
            </p>
          </div>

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
      </main>

      <CreateWorldDialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onCreated={handleCreated}
      />

      <UpsellModal
        open={upsellOpen}
        onClose={() => setUpsellOpen(false)}
        gate="generate_new_world"
      />
    </AppShell>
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
