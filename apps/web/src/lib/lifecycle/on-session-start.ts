/**
 * Deterministic `onSessionStart` lifecycle hook.
 *
 * Runs once per session, before the orchestrator's first prompt is
 * assembled. Reads the world pack, picks a starting location, primes
 * any active-situation clocks, and stamps the result on
 * `session.worldState.lifecycle.onSessionStart`. The next chat-route
 * step refreshes its session snapshot, so the orchestrator's first
 * prompt sees `currentLocationId` and `activeClocks` already populated
 * — no `set_party_location` / `start_situation_clock` tool calls
 * needed on turn 1.
 *
 * The point of the hook is to keep the LLM out of state-setting glue
 * work that should be deterministic. The orchestrator's job on turn 1
 * is to dispatch `scene_framer`; everything else has already been
 * computed from data the pack already declares.
 *
 * Idempotency: the lifecycle flag is the source of truth. The fast
 * path is a single session read and a flag check; subsequent calls
 * (e.g. a turn-1 retry) return `{ ran: false, reason: "already-
 * completed" }` without touching state. As a belt-and-suspenders
 * guard, a session that has `currentLocationId + activeClocks`
 * populated but the flag missing is also treated as already-done —
 * we write the flag retroactively and return.
 */

import type { ToolContext } from "@mythxengine/types";
import type { SessionState, ActiveClock } from "@mythxengine/types";
import { EventTypes } from "@mythxengine/tools";
import { emitGMEvent } from "@mythxengine/tools";

/**
 * Strategy used to resolve the starting location, surfaced on the
 * lifecycle flag so the eval harness can assert which path won.
 */
export type StartingLocationStrategy =
  | "arc-hub"
  | "active-situation"
  | "first-location-id"
  | "explicit-meta";

export interface FramingContext {
  locationId: string;
  locationName: string | null;
  locationDescription: string | null;
  openingSceneHint: string | null;
  activeClockNames: string[];
}

export interface OnSessionStartRanResult {
  ran: true;
  startedAt: string;
  resolvedFrom: StartingLocationStrategy;
  currentLocationId: string;
  locationName: string | null;
  startedClocks: Array<{ situationId: string; clockId: string; name: string }>;
  framingContext: FramingContext;
}

export interface OnSessionStartSkippedResult {
  ran: false;
  reason:
    | "already-completed"
    | "no-world-pack"
    | "no-pc"
    | "no-location-found"
    | "session-not-found";
}

export type OnSessionStartResult = OnSessionStartRanResult | OnSessionStartSkippedResult;

/**
 * Shape of `session.worldState.lifecycle.onSessionStart` once the
 * hook has run. Versioned so future migrations can branch on it.
 */
export interface OnSessionStartFlag {
  version: 1;
  completedAt: string;
  resolvedFrom: StartingLocationStrategy;
  locationId: string;
  clockIds: string[];
}

interface WorldStateLifecycle {
  onSessionStart?: OnSessionStartFlag;
}

/**
 * Minimal compiled-pack shape we read. The pack carries many more
 * fields; the hook only inspects what it actually uses.
 */
interface PackLike {
  meta?: {
    startingLocationId?: string;
  };
  locations?: Record<
    string,
    {
      name?: string;
      description?: string;
    }
  >;
  situations?: Record<
    string,
    {
      id?: string;
      name?: string;
      status?: "dormant" | "brewing" | "active" | "resolved" | "failed";
      locations?: { primary?: string[] };
      clock?: {
        id: string;
        name: string;
        doom: string;
        stages: Array<{
          id: string;
          name: string;
          description: string;
          trigger: unknown;
          consequences: unknown;
          reversible: boolean;
        }>;
      };
    }
  >;
  arcs?: Record<
    string,
    {
      structure?: {
        type?: string;
        hub?: string;
      };
    }
  >;
  narrativeGuidance?: {
    openingScenes?: string[];
  };
}

export interface OnSessionStartOptions {
  worldPackId: string;
  /** Turn id to stamp on emitted events for training-corpus grouping. */
  turnId?: string;
}

/**
 * Resolve the starting location id by trying, in order:
 *   1. `meta.startingLocationId` — explicit pack override (future-friendly).
 *   2. The hub situation of the first `hub_spoke` arc → first primary location.
 *   3. The first situation with `status: "active"` → first primary location.
 *   4. The lexicographically first location id (deterministic fallback).
 *
 * Each strategy validates that the resolved id exists in `pack.locations`.
 * Returns `null` if no strategy yields a valid id.
 */
function resolveStartingLocation(
  pack: PackLike
): { locationId: string; strategy: StartingLocationStrategy } | null {
  const locations = pack.locations ?? {};
  const hasLocation = (id: string | undefined): id is string =>
    typeof id === "string" && id.length > 0 && id in locations;

  // 1. Explicit meta override (future-friendly; not on the schema today).
  if (hasLocation(pack.meta?.startingLocationId)) {
    return { locationId: pack.meta!.startingLocationId!, strategy: "explicit-meta" };
  }

  const situations = pack.situations ?? {};

  // 2. hub_spoke arc → hub situation → first primary location.
  for (const arc of Object.values(pack.arcs ?? {})) {
    if (arc.structure?.type === "hub_spoke" && typeof arc.structure.hub === "string") {
      const hub = situations[arc.structure.hub];
      const primary = hub?.locations?.primary?.[0];
      if (hasLocation(primary)) {
        return { locationId: primary, strategy: "arc-hub" };
      }
    }
  }

  // 3. First active situation's first primary location. We sort by
  // situation id for determinism — `Object.values` order isn't a
  // language guarantee for non-integer keys, and a deterministic
  // pick is what makes the eval scenario meaningful.
  const activeSituationIds = Object.keys(situations)
    .filter((id) => situations[id]?.status === "active")
    .sort();
  for (const sid of activeSituationIds) {
    const primary = situations[sid]?.locations?.primary?.[0];
    if (hasLocation(primary)) {
      return { locationId: primary, strategy: "active-situation" };
    }
  }

  // 4. Lexicographically first location id.
  const allLocationIds = Object.keys(locations).sort();
  if (allLocationIds.length > 0) {
    return { locationId: allLocationIds[0], strategy: "first-location-id" };
  }

  return null;
}

/**
 * Build an `ActiveClock` from a pack situation, anchored at the
 * session's current game time. Mirrors `start_situation_clock`'s
 * runtime shape so downstream consumers (tick_clock, the UI clock
 * panel) see no difference.
 */
function buildActiveClock(
  situationId: string,
  situation: NonNullable<PackLike["situations"]>[string],
  gameTime: SessionState["gameTime"]
): ActiveClock | null {
  const clock = situation.clock;
  if (!clock) return null;
  return {
    clockId: clock.id,
    situationId,
    name: clock.name,
    doom: clock.doom,
    currentStage: 0,
    startedAt: { ...gameTime },
    paused: false,
    totalStages: clock.stages.length,
    stages: clock.stages,
  };
}

/**
 * Run the session-start hook. Idempotent: subsequent calls on the
 * same session return `{ ran: false, reason: "already-completed" }`.
 *
 * Caller is responsible for narrowing on `ran: true` before reading
 * the framing context; the chat route uses this to refresh its
 * session snapshot before assembling the orchestrator's prompt.
 */
export async function runOnSessionStart(
  ctx: ToolContext,
  opts: OnSessionStartOptions
): Promise<OnSessionStartResult> {
  if (!ctx.sessionId) {
    throw new Error("runOnSessionStart: ctx.sessionId is required");
  }
  const sessionId = ctx.sessionId;

  const session = (await ctx.sessions.get(sessionId)) as SessionState | null;
  if (!session) return { ran: false, reason: "session-not-found" };

  const worldState = (session.worldState ?? {}) as Record<string, unknown>;
  const lifecycle = (worldState.lifecycle ?? {}) as WorldStateLifecycle;

  // Fast-path: hook already ran.
  if (lifecycle.onSessionStart?.completedAt) {
    return { ran: false, reason: "already-completed" };
  }

  // Belt-and-suspenders: session already has the deterministic state
  // even though the flag is missing (manual edit, pre-hook session).
  // Stamp the flag retroactively so future checks land in the fast
  // path, and return without re-priming clocks.
  if (session.currentLocationId && (session.activeClocks?.length ?? 0) > 0) {
    const retroFlag: OnSessionStartFlag = {
      version: 1,
      completedAt: new Date().toISOString(),
      resolvedFrom: "first-location-id",
      locationId: session.currentLocationId,
      clockIds: (session.activeClocks ?? []).map((c) => c.clockId),
    };
    const merged = {
      ...session,
      worldState: {
        ...(session.worldState ?? {}),
        lifecycle: {
          ...((session.worldState as { lifecycle?: WorldStateLifecycle })?.lifecycle ?? {}),
          onSessionStart: retroFlag,
        },
      },
    } as SessionState;
    await ctx.sessions.save(merged);
    return { ran: false, reason: "already-completed" };
  }

  if (!opts.worldPackId) {
    return { ran: false, reason: "no-world-pack" };
  }
  if (Object.keys(session.characters ?? {}).length === 0) {
    return { ran: false, reason: "no-pc" };
  }

  const pack = (await ctx.worldPacks.get(opts.worldPackId)) as PackLike | null;
  if (!pack) {
    return { ran: false, reason: "no-world-pack" };
  }

  const resolved = resolveStartingLocation(pack);
  if (!resolved) {
    return { ran: false, reason: "no-location-found" };
  }

  // Prime clocks for situations marked `active`. We intentionally
  // skip `brewing` here — brewing means "ticking but not yet
  // engaged", and the narrative-ignition decision belongs to the
  // scene_framer beat, not the deterministic hook.
  const newActiveClocks: ActiveClock[] = [];
  const startedClockMeta: OnSessionStartRanResult["startedClocks"] = [];
  const situations = pack.situations ?? {};
  const activeSituationIds = Object.keys(situations)
    .filter((id) => situations[id]?.status === "active")
    .sort();
  for (const sid of activeSituationIds) {
    const built = buildActiveClock(sid, situations[sid], session.gameTime);
    if (!built) continue;
    newActiveClocks.push(built);
    startedClockMeta.push({
      situationId: sid,
      clockId: built.clockId,
      name: built.name,
    });
  }

  const completedAt = new Date().toISOString();
  const flag: OnSessionStartFlag = {
    version: 1,
    completedAt,
    resolvedFrom: resolved.strategy,
    locationId: resolved.locationId,
    clockIds: startedClockMeta.map((c) => c.clockId),
  };

  // Dedupe against any pre-existing active clocks. The retroactive
  // fast-path catches the fully-populated session case (both
  // currentLocationId AND activeClocks set), but a half-populated
  // session — e.g. activeClocks set but currentLocationId missing,
  // which can happen after a partial migration or manual sqlite edit
  // — falls through to this main flow. Without dedupe we'd append a
  // second copy of the same clocks AND re-emit CLOCK_STARTED for each,
  // corrupting state and confusing downstream consumers. Filter by
  // clockId so an existing clock blocks the same-id clock from this
  // run's priming, but a genuinely-new situation still primes.
  const existingClockIds = new Set((session.activeClocks ?? []).map((c) => c.clockId));
  const dedupedNewClocks = newActiveClocks.filter((c) => !existingClockIds.has(c.clockId));
  const dedupedStartedClockMeta = startedClockMeta.filter((c) => !existingClockIds.has(c.clockId));

  const locationEntry = pack.locations?.[resolved.locationId];
  const framingContext: FramingContext = {
    locationId: resolved.locationId,
    locationName: locationEntry?.name ?? null,
    locationDescription: locationEntry?.description ?? null,
    openingSceneHint: pack.narrativeGuidance?.openingScenes?.[0] ?? null,
    activeClockNames: dedupedStartedClockMeta.map((c) => c.name),
  };

  // The persisted flag should reflect what was *actually* primed in
  // this run (post-dedupe), so a retry doesn't re-claim authorship of
  // clocks that were already there.
  const dedupedFlag: OnSessionStartFlag = {
    ...flag,
    clockIds: dedupedStartedClockMeta.map((c) => c.clockId),
  };

  const updated: SessionState = {
    ...session,
    currentLocationId: resolved.locationId,
    activeClocks: [...(session.activeClocks ?? []), ...dedupedNewClocks],
    worldState: {
      ...(session.worldState ?? {}),
      lifecycle: {
        ...((session.worldState as { lifecycle?: WorldStateLifecycle })?.lifecycle ?? {}),
        onSessionStart: dedupedFlag,
      },
    },
  };
  await ctx.sessions.save(updated);

  // Emit one CLOCK_STARTED per primed clock so the gameplay-events
  // sink and any UI subscribers see the same shape they would from
  // a real start_situation_clock call. Use the deduped list so a
  // half-populated retry doesn't re-emit events for clocks that
  // already existed before this run.
  for (const c of dedupedStartedClockMeta) {
    emitGMEvent(
      ctx.eventBus,
      sessionId,
      EventTypes.CLOCK_STARTED,
      {
        clockId: c.clockId,
        clockName: c.name,
        situationId: c.situationId,
      },
      "on_session_start",
      opts.turnId
    );
  }

  // Single FRAMING_CONTEXT_READY event for UI consumers. We send the
  // structured framingContext so subscribers don't have to re-query
  // session state. The orchestrator reads the same block via the
  // refreshed session snapshot — the event is for the UI.
  emitGMEvent(
    ctx.eventBus,
    sessionId,
    EventTypes.FRAMING_CONTEXT_READY,
    framingContext as unknown as Record<string, unknown>,
    "on_session_start",
    opts.turnId
  );

  return {
    ran: true,
    startedAt: completedAt,
    resolvedFrom: resolved.strategy,
    currentLocationId: resolved.locationId,
    locationName: locationEntry?.name ?? null,
    // Reflect what this run actually primed, post-dedupe. A
    // half-populated retry that finds c-a already present should
    // report `startedClocks: []`, not the pre-dedupe list.
    startedClocks: dedupedStartedClockMeta,
    framingContext,
  };
}
