"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import type { EntityType } from "@/lib/world-entities";

export type WorldManifest = Record<EntityType, string[]>;

export interface ManifestLookup {
  manifest: WorldManifest | null;
  loading: boolean;
  /**
   * Resolve an id to its (type, id) location in the pack. Returns null
   * if the id isn't in any bucket. Constant-time after the manifest
   * loads thanks to the pre-built id→type reverse index.
   */
  lookup: (id: string) => { type: EntityType; id: string } | null;
  /** Refetch — call after a CRUD mutation that adds or removes entities. */
  refresh: () => Promise<void>;
}

/**
 * Loads and caches the world's id manifest for cross-entity link
 * resolution. One fetch per world open; refresh() invalidates after a
 * mutation. Builds a reverse index (id → type) on every manifest set so
 * lookups are O(1).
 *
 * Cross-type id collisions: extremely unlikely in slug-id world packs
 * (an item and a location both being "the-old-watch" would mean the
 * generation pipeline produced a name collision across types). When
 * they do happen, the reverse index keeps the FIRST-seen type — fine
 * for link rendering, but worth flagging if we ever see real collisions.
 */
export function useWorldManifest(worldId: string | null): ManifestLookup {
  const [manifest, setManifest] = useState<WorldManifest | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchManifest = useCallback(async () => {
    if (!worldId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/worlds/${worldId}/manifest`);
      if (!res.ok) {
        setManifest(null);
        return;
      }
      const data = (await res.json()) as { manifest?: WorldManifest };
      setManifest(data.manifest ?? null);
    } catch {
      setManifest(null);
    } finally {
      setLoading(false);
    }
  }, [worldId]);

  useEffect(() => {
    void fetchManifest();
  }, [fetchManifest]);

  // Reverse index: id → type. Rebuilt on every manifest change.
  const reverseIndex = useMemo(() => {
    const map = new Map<string, EntityType>();
    if (!manifest) return map;
    for (const [type, ids] of Object.entries(manifest) as Array<[EntityType, string[]]>) {
      for (const id of ids) {
        if (!map.has(id)) map.set(id, type);
      }
    }
    return map;
  }, [manifest]);

  const lookup = useCallback(
    (id: string) => {
      const type = reverseIndex.get(id);
      return type ? { type, id } : null;
    },
    [reverseIndex]
  );

  return { manifest, loading, lookup, refresh: fetchManifest };
}
