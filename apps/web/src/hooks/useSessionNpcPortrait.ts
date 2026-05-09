"use client";

/**
 * useSessionNpcPortrait — fetch a runtime NPC's portrait URL.
 *
 * Mirrors `useNpcPortrait` but hits the session-scoped runtime-npcs
 * route. Used by the dialogue card as a fallback when the speaking
 * NPC isn't in the world pack — fabricated NPCs registered via
 * `add_npc` live on session state and their portraits go to session
 * media.
 *
 * Returns null until the fetch lands or if the NPC has no portrait.
 * No-op when either id is null, so callers without a session id get
 * a clean "no portrait" result without spinning.
 */

import { useEffect, useRef, useState } from "react";

interface RuntimeNpc {
  id?: string;
  name?: string;
  images?: {
    portrait?: { url?: string };
  };
}

interface RuntimeNpcsResponse {
  npcs?: Record<string, RuntimeNpc>;
}

export interface UseSessionNpcPortraitResult {
  imageUrl: string | null;
  loading: boolean;
  error: string | null;
}

export function useSessionNpcPortrait(
  sessionId: string | null | undefined,
  npcId: string | null | undefined
): UseSessionNpcPortraitResult {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestToken = useRef(0);

  useEffect(() => {
    if (!sessionId || !npcId) {
      ++requestToken.current;
      setImageUrl(null);
      setLoading(false);
      setError(null);
      return;
    }

    const token = ++requestToken.current;
    // Clear the prior NPC's image immediately — without this the
    // dialogue card briefly shows the previous speaker's face during
    // the round-trip when `npcId` flips.
    setImageUrl(null);
    setLoading(true);
    setError(null);

    fetch(
      `/api/sessions/${encodeURIComponent(sessionId)}/runtime-npcs?npcId=${encodeURIComponent(npcId)}`
    )
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? `Failed to load runtime npc (${res.status})`);
        }
        return res.json() as Promise<RuntimeNpcsResponse>;
      })
      .then((data) => {
        if (token !== requestToken.current) return;
        const entity = data.npcs?.[npcId];
        const url =
          typeof entity?.images?.portrait?.url === "string" ? entity.images.portrait.url : null;
        setImageUrl(url);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (token !== requestToken.current) return;
        setImageUrl(null);
        setError(err instanceof Error ? err.message : "Failed to load runtime npc portrait");
        setLoading(false);
      });
  }, [sessionId, npcId]);

  return { imageUrl, loading, error };
}
