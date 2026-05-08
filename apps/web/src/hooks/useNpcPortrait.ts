"use client";

/**
 * useNpcPortrait — fetch an NPC's pack-bundled portrait image.
 *
 * Mirrors `useLocationScene`: hits the entity-list route (which is the
 * one that hydrates `images.portrait.url` from the WorldMediaManager
 * manifest) and plucks the matching NPC entry. Used by DialogueStage /
 * DialogueToolPart so dialogue cards can show the speaking NPC's
 * pack-bundled portrait instead of an emoji fallback.
 *
 * Returns `null` until the fetch lands or if the NPC has no portrait.
 * The hook is a no-op when either id is null, so callers without a
 * world pack get a clean "no portrait" result without spinning.
 */

import { useEffect, useRef, useState } from "react";

interface NpcEntity {
  id?: string;
  name?: string;
  images?: {
    portrait?: { url?: string };
  };
}

interface EntitiesListResponse {
  entities?: Record<string, NpcEntity>;
}

export interface UseNpcPortraitResult {
  imageUrl: string | null;
  loading: boolean;
  error: string | null;
}

export function useNpcPortrait(
  worldPackId: string | null | undefined,
  npcId: string | null | undefined
): UseNpcPortraitResult {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Token used to invalidate in-flight responses when the inputs
  // change mid-flight — same staleness-guard pattern as
  // useLocationScene. Without it a slow first request could land
  // after a fast second request and overwrite the correct image.
  const requestToken = useRef(0);

  useEffect(() => {
    if (!worldPackId || !npcId) {
      ++requestToken.current;
      setImageUrl(null);
      setLoading(false);
      setError(null);
      return;
    }

    const token = ++requestToken.current;
    setLoading(true);
    setError(null);

    fetch(`/api/worlds/${encodeURIComponent(worldPackId)}/entities?type=npcs`)
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `Failed to load npcs (${res.status})`);
        }
        return res.json() as Promise<EntitiesListResponse>;
      })
      .then((data) => {
        if (token !== requestToken.current) return;
        const entity = data.entities?.[npcId];
        const url =
          typeof entity?.images?.portrait?.url === "string" ? entity.images.portrait.url : null;
        setImageUrl(url);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (token !== requestToken.current) return;
        setImageUrl(null);
        setError(err instanceof Error ? err.message : "Failed to load npc portrait");
        setLoading(false);
      });
  }, [worldPackId, npcId]);

  return { imageUrl, loading, error };
}
