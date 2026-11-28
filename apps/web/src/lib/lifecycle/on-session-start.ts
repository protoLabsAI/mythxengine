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
 * completed" }` without touching state. The flag is claimed through
 * `ctx.sessions.mutate()` (the revision-checked compare-and-set seam),
 * which re-checks it against the committed state: of two concurrent
 * calls exactly one primes clocks and emits events; the other returns
 * `already-completed` and emits nothing. As a belt-and-suspenders
 * guard, a session that has `currentLocationId + activeClocks`
 * populated but the flag missing is also treated as already-done —
 * we write the flag retroactively (`resolvedFrom: "retroactive"`) and
 * return.
 */

import { resolveWorldImage, type WorldImageCandidate } from "@mythxengine/worlds";
import type { ToolContext } from "@mythxengine/types";
import type { SessionState, ActiveClock, GameTime } from "@mythxengine/types";
import { EventTypes } from "@mythxengine/tools";
import { emitGMEvent } from "@mythxengine/tools";
import type { FrameSceneOutput } from "@mythxengine/tools";

/**
 * Strategy used to resolve the starting location, surfaced on the
 * lifecycle flag so the eval harness can assert which path won.
 */
export type StartingLocationStrategy =
  | "arc-hub"
  | "active-situation"
  | "first-location-id"
  | "explicit-meta"
  /**
   * The hook did not resolve a location: the session already carried
   * `currentLocationId + activeClocks` without the flag, and the flag
   * was stamped retroactively over that existing state.
   */
  | "retroactive";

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
  /**
   * Scene card payload, shaped exactly like `FrameSceneOutput`. The
   * chat route writes this into the response stream as a synthetic
   * `tool-frame_scene` UI message part on turn 1 so the scene card
   * renders deterministically before the orchestrator emits a token.
   * The orchestrator's job is to dispatch `scene_framer` for the
   * opening prose — never to call `frame_scene` itself.
   */
  sceneCard: FrameSceneOutput;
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
      /** Atmospheric details for the scene card. */
      atmosphere?: string;
      /** Notable features for the sensory hook. */
      features?: string[];
      /** Layout discriminator on the scene card. */
      type?: string;
      /** Pack-bundled image URLs by role (`scene`, `banner`, etc.). */
      images?: Record<string, { url?: string; alt?: string } | undefined>;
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
 * Format game time as a human-readable string. Mirrors the format
 * used by `frame_scene` so the synthetic scene card the chat route
 * injects on turn 1 is shape-identical to a real `frame_scene` tool
 * result.
 */
function formatGameTime(time: GameTime): string {
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? "AM" : "PM";
  const min = time.minute.toString().padStart(2, "0");
  return `Day ${time.day}, ${hour12}:${min} ${ampm}`;
}

function getTimeOfDay(hour: number): string {
  if (hour >= 5 && hour < 8) return "early morning";
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 14) return "midday";
  if (hour >= 14 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 20) return "evening";
  if (hour >= 20 && hour < 23) return "night";
  return "late night";
}

const TIME_DETAILS: Record<string, string> = {
  "early morning":
    "The air is cool, dew still clinging to surfaces. Early light casts long shadows.",
  morning: "Bright daylight illuminates the area. The day's activity is building.",
  midday: "The sun is high, shadows at their shortest. Heat radiates from exposed surfaces.",
  afternoon: "Golden afternoon light slants across the scene. The day begins to wind down.",
  evening: "Sunset colors paint the sky. Shadows lengthen as darkness approaches.",
  night: "Darkness has fallen. Torchlight or moonlight provides the only illumination.",
  "late night": "Deep night. The world is quiet, sounds carrying far in the stillness.",
};

/**
 * Build the deterministic scene card for the resolved opening
 * location. Shape matches `FrameSceneOutput` so the chat route can
 * write it straight into the UI stream as a synthetic
 * `tool-frame_scene` part — no model call needed for the card.
 *
 * Image URL is best-effort: we ask the world-media manager for any
 * accepted media attached to this location before its bundled image, using the
 * shared scene → banner → portrait role preference. A pack without media still
 * gets a card (the UI renders a placeholder).
 */
async function buildSceneCardInner(
  ctx: ToolContext,
  packId: string,
  locationId: string,
  locationEntry: NonNullable<PackLike["locations"]>[string] | undefined,
  gameTime: GameTime
): Promise<FrameSceneOutput> {
  const locationName = locationEntry?.name ?? locationId;
  const timeOfDay = getTimeOfDay(gameTime.hour);

  const sensory: string[] = [];
  if (locationEntry?.atmosphere) sensory.push(`Atmosphere: ${locationEntry.atmosphere}`);
  if (locationEntry?.features && locationEntry.features.length > 0) {
    sensory.push(`Features: ${locationEntry.features.slice(0, 3).join(", ")}`);
  }
  if (TIME_DETAILS[timeOfDay]) sensory.push(`Time: ${TIME_DETAILS[timeOfDay]}`);

  let media: WorldImageCandidate[] = [];
  if (ctx.worldMedia) {
    try {
      media = await ctx.worldMedia.listByEntity(packId, "location", locationId);
    } catch {
      // Best effort: retain the bundled fallback if the manifest cannot be read.
    }
  }
  const imageUrl = resolveWorldImage({
    worldId: packId,
    media,
    images: locationEntry?.images,
    role: "scene",
    alt: locationName,
  })?.image.url;

  return {
    framing: {
      location: locationName,
      timeContext: `${formatGameTime(gameTime)} - ${timeOfDay}`,
      atmosphere: locationEntry?.atmosphere ?? "neutral",
      sensory,
    },
    description: {
      opening: `You arrive at ${locationName} as ${timeOfDay} settles in.`,
      atmosphere: locationEntry?.atmosphere ?? "The atmosphere is expectant.",
      details:
        locationEntry?.features && locationEntry.features.length > 0
          ? locationEntry.features.slice(0, 2).join(". ")
          : "Take in your surroundings.",
    },
    promptForPlayers: "What catches your attention first?",
    tip: "Establish the scene quickly, then ask what they do. Don't over-describe before players engage.",
    // splash layout matches the cinematic-open card the UI renders
    // for new sessions; later in-session frame_scene calls choose
    // their own layout based on the situation.
    layout: "splash",
    ...(imageUrl ? { imageUrl } : {}),
  };
}

/**
 * Rebuild the opening framing payload (FramingContext + sceneCard)
 * from a refreshed session and its world pack. Used by the chat
 * route on the `already-completed` retry path — the hook fast-paths
 * without recomputing these, but a duplicate or restarted turn-1
 * request still needs the synthetic scene card to render. Both
 * outputs are fully deterministic from pack + session, so the
 * recomputation matches what `runOnSessionStart` produced on the
 * original run.
 *
 * Returns `null` when the inputs don't yield a usable framing —
 * missing pack, missing location entry, or no `currentLocationId`
 * on the session. The chat route falls back to legacy behavior in
 * that case.
 */
export async function rebuildOpeningFraming(
  ctx: ToolContext,
  opts: {
    worldPackId: string;
    session: SessionState;
  }
): Promise<{
  framingContext: FramingContext;
  sceneCard: FrameSceneOutput;
  currentLocationId: string;
} | null> {
  const locationId = opts.session.currentLocationId;
  if (!locationId) return null;
  const pack = (await ctx.worldPacks.get(opts.worldPackId)) as PackLike | null;
  if (!pack) return null;
  const locationEntry = pack.locations?.[locationId];
  if (!locationEntry) return null;

  const framingContext: FramingContext = {
    locationId,
    locationName: locationEntry.name ?? null,
    locationDescription: locationEntry.description ?? null,
    openingSceneHint: pack.narrativeGuidance?.openingScenes?.[0] ?? null,
    activeClockNames: (opts.session.activeClocks ?? []).map((c) => c.name),
  };
  const sceneCard = await buildSceneCardInner(
    ctx,
    opts.worldPackId,
    locationId,
    locationEntry,
    opts.session.gameTime
  );
  return { framingContext, sceneCard, currentLocationId: locationId };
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
  // A stageless clock has nothing to tick toward and would project as a
  // 0-segment clock the snapshot rejects (#1221) — don't prime it.
  if (!clock || clock.stages.length === 0) return null;
  return {
    clockId: clock.id,
    situationId,
    name: clock.name,
    doom: clock.doom,
    currentStage: 0,
    startedAt: { ...gameTime },
    paused: false,
    // Primed clocks are GM-state: revealing them all at session start
    // spoils the threats. The GM reveals via `reveal_clock` when the
    // fiction surfaces them.
    playerVisible: false,
    totalStages: clock.stages.length,
    stages: clock.stages,
  };
}

function readFlag(state: SessionState): OnSessionStartFlag | undefined {
  return (state.worldState as { lifecycle?: WorldStateLifecycle } | undefined)?.lifecycle
    ?.onSessionStart;
}

function withFlag(state: SessionState, flag: OnSessionStartFlag): SessionState {
  return {
    ...state,
    worldState: {
      ...(state.worldState ?? {}),
      lifecycle: {
        ...((state.worldState as { lifecycle?: WorldStateLifecycle })?.lifecycle ?? {}),
        onSessionStart: flag,
      },
    },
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
  // path, and return without re-priming clocks. The stamp goes through
  // mutate() so it never overwrites a flag a concurrent run committed.
  if (session.currentLocationId && (session.activeClocks?.length ?? 0) > 0) {
    const committed = await ctx.sessions.mutate(sessionId, (state) => {
      if (readFlag(state)?.completedAt) return;
      if (!state.currentLocationId) return;
      const retroFlag: OnSessionStartFlag = {
        version: 1,
        completedAt: new Date().toISOString(),
        resolvedFrom: "retroactive",
        locationId: state.currentLocationId,
        clockIds: (state.activeClocks ?? []).map((c) => c.clockId),
      };
      return withFlag(state, retroFlag);
    });
    if (!committed) return { ran: false, reason: "session-not-found" };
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
  const situations = pack.situations ?? {};
  const activeSituationIds = Object.keys(situations)
    .filter((id) => situations[id]?.status === "active")
    .sort();

  const completedAt = new Date().toISOString();

  // Claim the flag atomically. `change` re-checks the flag on the
  // committed state, so when two calls race past the fast-path read
  // only one of them writes it; the loser sees the winner's flag on
  // its retry and leaves the session alone. `change` may run more than
  // once, so everything it produces is reset per attempt and derived
  // from the state it is handed — nothing is emitted until the write
  // has committed.
  let claimed = false;
  let dedupedStartedClockMeta: OnSessionStartRanResult["startedClocks"] = [];
  const committed = await ctx.sessions.mutate(sessionId, (state) => {
    claimed = false;
    dedupedStartedClockMeta = [];
    if (readFlag(state)?.completedAt) return;

    const newActiveClocks: ActiveClock[] = [];
    const startedClockMeta: OnSessionStartRanResult["startedClocks"] = [];
    for (const sid of activeSituationIds) {
      const built = buildActiveClock(sid, situations[sid], state.gameTime);
      if (!built) continue;
      newActiveClocks.push(built);
      startedClockMeta.push({
        situationId: sid,
        clockId: built.clockId,
        name: built.name,
      });
    }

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
    const existingClockIds = new Set((state.activeClocks ?? []).map((c) => c.clockId));
    const dedupedNewClocks = newActiveClocks.filter((c) => !existingClockIds.has(c.clockId));
    const deduped = startedClockMeta.filter((c) => !existingClockIds.has(c.clockId));

    // The persisted flag should reflect what was *actually* primed in
    // this run (post-dedupe), so a retry doesn't re-claim authorship of
    // clocks that were already there.
    const flag: OnSessionStartFlag = {
      version: 1,
      completedAt,
      resolvedFrom: resolved.strategy,
      locationId: resolved.locationId,
      clockIds: deduped.map((c) => c.clockId),
    };

    claimed = true;
    dedupedStartedClockMeta = deduped;
    return withFlag(
      {
        ...state,
        currentLocationId: resolved.locationId,
        activeClocks: [...(state.activeClocks ?? []), ...dedupedNewClocks],
      },
      flag
    );
  });
  if (!committed) return { ran: false, reason: "session-not-found" };
  if (!claimed) return { ran: false, reason: "already-completed" };

  const locationEntry = pack.locations?.[resolved.locationId];
  const framingContext: FramingContext = {
    locationId: resolved.locationId,
    locationName: locationEntry?.name ?? null,
    locationDescription: locationEntry?.description ?? null,
    openingSceneHint: pack.narrativeGuidance?.openingScenes?.[0] ?? null,
    activeClockNames: dedupedStartedClockMeta.map((c) => c.name),
  };

  // Build the scene card payload from worldPack location data. The
  // chat route writes this into the response stream as a synthetic
  // `tool-frame_scene` part on turn 1, so the cinematic card renders
  // before the orchestrator says a word. This replaces the legacy
  // turn-1 `frame_scene` LLM tool call entirely.
  const sceneCard = await buildSceneCardInner(
    ctx,
    opts.worldPackId,
    resolved.locationId,
    locationEntry,
    committed.gameTime
  );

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
    sceneCard,
  };
}
