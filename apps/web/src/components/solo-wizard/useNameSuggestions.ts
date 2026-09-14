"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";

/**
 * Names asked for per request. Four fills the name step's chip row and
 * covers the most blank names a submit can need: a nameless hero plus
 * three nameless companions.
 */
const NAME_SUGGESTION_COUNT = 4;

/** GET /api/worlds/[worldId]/name-suggestions response. */
const NameSuggestionsResponseSchema = z.object({
  suggestions: z.array(z.string()),
});

/** Name suggestions for one (world, archetype), as the name step shows them. */
export type NameSuggestions =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; names: string[] }
  | { status: "error" };

type SettledNameSuggestions = Extract<NameSuggestions, { status: "ready" | "error" }>;
type NameSuggestionOutcome = SettledNameSuggestions | { status: "cancelled" };

interface NameSuggestionRequest {
  pending: Promise<NameSuggestionOutcome>;
  controller: AbortController;
  settled: boolean;
}

const IDLE: NameSuggestions = { status: "idle" };
const LOADING: NameSuggestions = { status: "loading" };

export interface UseNameSuggestionsOptions {
  worldId: string | null;
  archetypeId: string | null;
  /**
   * Whether a request may start — true only while the wizard is on the
   * name step. Leaving that step keeps the current key alive so submit can
   * await it; changing world or archetype cancels the abandoned key.
   */
  enabled: boolean;
}

export interface NameSuggestionsHandle {
  /** Suggestions for the current (world, archetype). */
  suggestions: NameSuggestions;
  /** Re-roll the current (world, archetype). A no-op off the name step or mid-request. */
  refresh: () => void;
  /**
   * The current (world, archetype)'s names, for filling blank names at
   * submit: waits for a request still in flight and never starts one.
   * Empty when no request was made or it failed; null when the request was
   * cancelled because its key or wizard lifetime ended.
   */
  settled: () => Promise<string[] | null>;
}

function nameSuggestionsKey(worldId: string, archetypeId: string): string {
  return JSON.stringify([worldId, archetypeId, NAME_SUGGESTION_COUNT]);
}

async function fetchNameSuggestions(
  worldId: string,
  archetypeId: string,
  signal: AbortSignal
): Promise<NameSuggestionOutcome> {
  const params = new URLSearchParams({ archetypeId, count: String(NAME_SUGGESTION_COUNT) });
  try {
    const response = await fetch(`/api/worlds/${worldId}/name-suggestions?${params}`, { signal });
    if (!response.ok) {
      console.warn(`[useNameSuggestions] name-suggestions returned HTTP ${response.status}`);
      return { status: "error" };
    }
    const parsed = NameSuggestionsResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.warn("[useNameSuggestions] Unexpected response shape:", parsed.error.issues);
      return { status: "error" };
    }
    return { status: "ready", names: parsed.data.suggestions };
  } catch (err) {
    if (signal.aborted) return { status: "cancelled" };
    console.warn("[useNameSuggestions] Request failed:", err);
    return { status: "error" };
  }
}

/**
 * The solo wizard's one owner of `GET /api/worlds/:id/name-suggestions`.
 * Every suggestion is a model round trip, so the wizard makes at most one
 * request per (world, archetype, count) (#722):
 *
 * - Only the name step starts a request (`enabled`). Leaving the step and
 *   coming back, or switching back to an archetype already asked about,
 *   reuses the result instead of asking again.
 * - The submit fills blank names from {@link NameSuggestionsHandle.settled}
 *   rather than fetching names of its own.
 * - Moving forward with the same key keeps its request alive so submit can
 *   fill blanks from it. Selecting another world or archetype aborts the
 *   abandoned request; returning to that key can deliberately start again.
 * - Wizard unmount aborts every pending key, and the route forwards that
 *   abort to the model call.
 *
 * Hosting this in the wizard rather than the step also keeps dev Strict
 * Mode to one request: the step's first render is a dependency change, not
 * a mount, so its effect runs once.
 */
export function useNameSuggestions({
  worldId,
  archetypeId,
  enabled,
}: UseNameSuggestionsOptions): NameSuggestionsHandle {
  const key = worldId && archetypeId ? nameSuggestionsKey(worldId, archetypeId) : null;
  const [results, setResults] = useState<Readonly<Record<string, NameSuggestions>>>({});
  // The latest request per key — both the dedupe record and what
  // settled() waits on. A refresh replaces its key's entry.
  const requestsRef = useRef(new Map<string, NameSuggestionRequest>());
  const lifetimeRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    const requests = requestsRef.current;
    return () => {
      lifetime.abort();
      for (const entry of requests.values()) entry.controller.abort();
      requests.clear();
    };
  }, []);

  const request = useCallback((ids: { worldId: string; archetypeId: string }) => {
    const lifetime = lifetimeRef.current;
    if (!lifetime || lifetime.signal.aborted) return;
    const requestKey = nameSuggestionsKey(ids.worldId, ids.archetypeId);
    const controller = new AbortController();
    const pending = fetchNameSuggestions(ids.worldId, ids.archetypeId, controller.signal);
    const entry: NameSuggestionRequest = { pending, controller, settled: false };
    requestsRef.current.set(requestKey, entry);
    setResults((prev) => ({ ...prev, [requestKey]: LOADING }));
    void pending.then((result) => {
      entry.settled = true;
      // Unmounted, or superseded by a refresh of the same key.
      if (
        result.status === "cancelled" ||
        lifetime.signal.aborted ||
        requestsRef.current.get(requestKey) !== entry
      )
        return;
      setResults((prev) => ({ ...prev, [requestKey]: result }));
    });
  }, []);

  useEffect(() => {
    const requests = requestsRef.current;
    for (const [requestKey, entry] of requests) {
      if (requestKey === key || entry.settled) continue;
      entry.controller.abort();
      requests.delete(requestKey);
      setResults((prev) => {
        if (prev[requestKey]?.status !== "loading") return prev;
        const next = { ...prev };
        delete next[requestKey];
        return next;
      });
    }
  }, [key]);

  useEffect(() => {
    if (!enabled || !worldId || !archetypeId) return;
    if (requestsRef.current.has(nameSuggestionsKey(worldId, archetypeId))) return;
    request({ worldId, archetypeId });
  }, [enabled, worldId, archetypeId, request]);

  const current = key ? results[key] : undefined;
  // Before the effect above has run, the name step would otherwise flash
  // an empty panel for a request that is about to start.
  const suggestions = current ?? (enabled && key ? LOADING : IDLE);

  const refresh = useCallback(() => {
    if (!enabled || !worldId || !archetypeId || current?.status === "loading") return;
    request({ worldId, archetypeId });
  }, [enabled, worldId, archetypeId, current, request]);

  const settled = useCallback(async () => {
    const entry = key ? requestsRef.current.get(key) : undefined;
    if (!entry) return [];
    const result = await entry.pending;
    if (result.status === "cancelled") return null;
    return result.status === "ready" ? result.names : [];
  }, [key]);

  return { suggestions, refresh, settled };
}
