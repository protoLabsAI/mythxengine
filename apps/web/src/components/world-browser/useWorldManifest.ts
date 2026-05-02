"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { z } from "zod";
import { ENTITY_TYPES, type EntityType } from "@/lib/world-entities";

export type WorldManifest = Record<EntityType, string[]>;

/**
 * Zod schema mirroring the GET /api/worlds/[worldId]/manifest response.
 * Validating at the boundary keeps the React state safe from a server
 * response that drifts away from the expected shape.
 */
const ManifestResponseSchema = z.object({
  manifest: z.object(
    Object.fromEntries(ENTITY_TYPES.map((t) => [t, z.array(z.string())])) as Record<
      EntityType,
      z.ZodArray<z.ZodString>
    >
  ),
});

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
 * Race protection: each fetch carries a request token so out-of-order
 * responses (refresh fires while a slower request is still in flight)
 * don't overwrite newer state. The cleanup function in useEffect
 * invalidates the in-flight token so unmount during a fetch is a no-op.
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

  // Request token: incremented on every fetch. Setters check that the
  // token they're racing matches the current "latest" token before
  // committing state. Two cases this guards against:
  //   1. worldId changes mid-fetch — old request resolves into the
  //      wrong manifest
  //   2. refresh() fires while a slower fetch is in flight — the
  //      slower response would otherwise overwrite the fresher one
  const latestRequestRef = useRef(0);

  const fetchManifest = useCallback(async () => {
    if (!worldId) {
      // Clear immediately so the consumer doesn't keep stale data
      // pointing at the wrong world.
      setManifest(null);
      setLoading(false);
      return;
    }
    const requestId = ++latestRequestRef.current;
    setLoading(true);
    try {
      const res = await fetch(`/api/worlds/${worldId}/manifest`);
      if (latestRequestRef.current !== requestId) return; // superseded
      if (!res.ok) {
        setManifest(null);
        return;
      }
      const json = await res.json();
      if (latestRequestRef.current !== requestId) return; // superseded
      const parsed = ManifestResponseSchema.safeParse(json);
      if (!parsed.success) {
        // Server returned something unexpected — log and degrade to
        // unresolved state rather than crashing the consumer.
        console.warn(
          "[useWorldManifest] manifest response failed schema validation:",
          parsed.error
        );
        setManifest(null);
        return;
      }
      setManifest(parsed.data.manifest);
    } catch {
      if (latestRequestRef.current !== requestId) return;
      setManifest(null);
    } finally {
      if (latestRequestRef.current === requestId) setLoading(false);
    }
  }, [worldId]);

  useEffect(() => {
    void fetchManifest();
    // Invalidate the in-flight request on unmount / worldId change so
    // a late response can't leak state into a stale consumer.
    return () => {
      latestRequestRef.current += 1;
    };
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
