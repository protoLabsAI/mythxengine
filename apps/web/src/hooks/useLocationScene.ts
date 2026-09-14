"use client";

/**
 * useLocationScene — fetch the current location's canonical scene data.
 *
 * Reads from `/api/worlds/[worldId]/entities?type=locations` (which already
 * hydrates `entity.images[role].url` from the WorldMediaManager manifest)
 * and distills the bits the persistent scene panel cares about: scene
 * image, name, description.
 *
 * Why list-then-pluck instead of the single-entity GET: the list route is
 * the only one that hydrates images from the media manifest. The single
 * GET returns raw compiled-pack JSON which won't have `images.scene.url`
 * set unless the pack JSON was authored with it inline.
 *
 * Cache scope: per (worldPackId, locationId) pair via React state. A
 * fresh fetch fires whenever either changes. We deliberately don't cache
 * across mounts — the underlying data is small and the hook is intended
 * for one-or-two consumers in the persistent scene UI.
 */

import { resolveWorldImage } from "@mythxengine/worlds";
import { useEffect, useRef, useState } from "react";

export interface LocationScene {
  /** Location display name from the pack */
  name: string | null;
  /** Accepted media or bundled fallback URL. */
  imageUrl: string | null;
  /** Long-form location description from the pack */
  description: string | null;
  /** Atmosphere line if the pack provides one */
  atmosphere: string | null;
  /** Connected location ids the party could move to */
  connections: string[];
}

const EMPTY_SCENE: LocationScene = {
  name: null,
  imageUrl: null,
  description: null,
  atmosphere: null,
  connections: [],
};

/**
 * Minimal shape of what we read off a location entity. The hydrated
 * Canonical image fields come from the entity-list route's media merge.
 */
interface LocationEntity {
  id?: string;
  name?: string;
  description?: string;
  atmosphere?: string;
  connections?: string[];
  images?: {
    scene?: { url?: string; alt: string };
    banner?: { url?: string; alt: string };
    portrait?: { url?: string; alt: string };
  };
}

interface EntitiesListResponse {
  entities?: Record<string, LocationEntity>;
}

export interface UseLocationSceneResult {
  scene: LocationScene;
  loading: boolean;
  error: string | null;
}

export function useLocationScene(
  worldPackId: string | null,
  locationId: string | null
): UseLocationSceneResult {
  const [scene, setScene] = useState<LocationScene>(EMPTY_SCENE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Token used to invalidate in-flight responses when the inputs change
  // mid-flight — the response from a stale (worldPackId, locationId) pair
  // must not overwrite the state for the current pair.
  const requestToken = useRef(0);

  useEffect(() => {
    if (!worldPackId || !locationId) {
      // Bump the token even on the null-input path so a previously
      // in-flight fetch (inputs became null mid-flight) can't land
      // late and resurrect a stale scene.
      ++requestToken.current;
      setScene(EMPTY_SCENE);
      setLoading(false);
      setError(null);
      return;
    }

    const token = ++requestToken.current;
    setLoading(true);
    setError(null);

    fetch(`/api/worlds/${encodeURIComponent(worldPackId)}/entities?type=locations`)
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `Failed to load locations (${res.status})`);
        }
        return res.json() as Promise<EntitiesListResponse>;
      })
      .then((data) => {
        if (token !== requestToken.current) return;
        const entity = data.entities?.[locationId];
        if (!entity) {
          // Location id present in game state but missing from the pack
          // — could be a fresh world where the pipeline hasn't completed,
          // or a stale id from a deleted entity. Surface as empty rather
          // than an error: the placeholder UI handles "no scene" cleanly.
          setScene(EMPTY_SCENE);
          setLoading(false);
          return;
        }
        setScene({
          name: typeof entity.name === "string" ? entity.name : null,
          imageUrl: resolveWorldImage({ images: entity.images, role: "scene" })?.image.url ?? null,
          description: typeof entity.description === "string" ? entity.description : null,
          atmosphere: typeof entity.atmosphere === "string" ? entity.atmosphere : null,
          connections: Array.isArray(entity.connections)
            ? entity.connections.filter((c): c is string => typeof c === "string")
            : [],
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (token !== requestToken.current) return;
        setScene(EMPTY_SCENE);
        setError(err instanceof Error ? err.message : "Failed to load location");
        setLoading(false);
      });
  }, [worldPackId, locationId]);

  return { scene, loading, error };
}
