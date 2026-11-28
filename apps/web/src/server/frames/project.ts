/**
 * GameFrame projection — state half of the frame loop.
 *
 * Projects persisted session state into the GameFrame envelope
 * (docs/frame-loop-design.md). This covers everything the database
 * knows: scene type from combat state, party HUD, clocks, time,
 * location name + pack-bundled scene art, and the combat band.
 *
 * What it deliberately does NOT fill: narration, dialogue/shop/rest
 * bands, and GM-curated actions — those are turn artifacts produced
 * while the GM resolves a player action, and are merged into the
 * frame by the turn flow (today: extracted from the /api/chat stream;
 * next: emitted directly by the frame turn executor). A state-only
 * projection therefore ships `narration: ""` and `actions: []`; the
 * frame surface treats that as "HUD refresh", not a new beat.
 */

import { resolveWorldImage, type WorldImageCandidate } from "@mythxengine/worlds";
import { randomUUID } from "node:crypto";
import { getDb, getSessionState, getWorldCompiled } from "@mythxengine/storage";
import {
  BASE_FITD,
  BASE_STRESS,
  createStressTracker,
  GameFrameSchema,
  type FrameCombat,
  type FrameEnemyTier,
  type FrameStressCosts,
  type GameFrame,
  type SessionState,
  type StressConfig,
} from "@mythxengine/types";
import { buildGameSnapshot } from "../game-loop/sync";
import { getFitd, parseDice, type RulesContext } from "@mythxengine/engine";
import { createSqliteToolContext, getWorldMediaManager } from "../../lib/sqlite-tool-context";
import { DB_PATH } from "../../lib/data-paths";

interface RawEnemy {
  id: string;
  name?: string;
  threat?: FrameEnemyTier;
  conditions?: Array<{ name: string } | string>;
  images?: { portrait?: { url?: string } };
}

interface RawStateForFrames {
  worldPackId?: string;
  currentLocationId?: string;
  enemies?: Record<string, RawEnemy>;
  worldState?: { frameTurn?: number; lastFrame?: unknown };
}

interface CompiledLocation {
  id: string;
  name?: string;
  images?: Record<string, { url?: string; alt?: string } | undefined>;
}

interface CompiledPackForFrames {
  /** Keyed by location id — same shape WorldContentPackSchema compiles to. */
  locations?: Record<string, CompiledLocation>;
}

async function resolveLocation(
  worldPackId: string | null,
  locationId: string | null
): Promise<{ name: string | null; sceneUrl: string | null; caption?: string; accepted?: boolean }> {
  if (!worldPackId || !locationId) return { name: null, sceneUrl: null };

  let name: string | null = null;
  let images: CompiledLocation["images"];

  try {
    const db = getDb(DB_PATH);
    const compiledJson = getWorldCompiled(db, worldPackId);
    if (compiledJson) {
      const pack = JSON.parse(compiledJson) as CompiledPackForFrames;
      // Compiled packs key locations by id (Record, not array) — the
      // previous `.find()` call threw on every lookup, so the HUD showed
      // "Unknown" even when currentLocationId was set.
      const loc = pack.locations?.[locationId];
      if (loc) {
        name = loc.name ?? null;
        images = loc.images;
      }
    }
  } catch (err) {
    console.error("[Frames] compiled location lookup failed", { worldPackId, locationId }, err);
  }

  let media: WorldImageCandidate[] = [];
  try {
    media = await getWorldMediaManager().listByEntity(worldPackId, "location", locationId);
  } catch (err) {
    console.error("[Frames] world-media lookup failed", { worldPackId, locationId }, err);
  }
  const resolved = resolveWorldImage({
    worldId: worldPackId,
    media,
    images,
    role: "scene",
    alt: name ?? locationId,
  });
  return {
    name,
    sceneUrl: resolved?.image.url ?? null,
    ...(resolved?.image.alt ? { caption: resolved.image.alt } : {}),
    accepted: resolved?.source === "accepted",
  };
}

/**
 * The world's stress-spend costs as the frame carries them. The push bonus
 * is parsed for the client's odds preview only when it is plain dice; an
 * expression that names an ability (or doesn't parse) ships without odds.
 */
export function stressCostsFor(config: StressConfig): FrameStressCosts {
  let dice: NonNullable<FrameStressCosts["pushBonus"]["dice"]> | undefined;
  try {
    const parsed = parseDice(config.pushBonus);
    if (!parsed.ability) {
      dice = { count: parsed.count, sides: parsed.sides, modifier: parsed.modifier };
    }
  } catch {
    dice = undefined;
  }
  const tracker = createStressTracker(config);
  const resistCosts = Object.values(config.resistSeverityCosts);
  return {
    push: config.pushCost,
    pushBonus: { expression: config.pushBonus, ...(dice ? { dice } : {}) },
    flashback: config.flashbackCost,
    resist: { min: Math.min(...resistCosts), max: Math.max(...resistCosts) },
    newTracker: { current: tracker.current, max: tracker.max },
  };
}

/**
 * Project the current persisted state of a session into a GameFrame.
 * Returns null if the session does not exist.
 *
 * @param turn — monotonic frame counter, owned by the turn flow. The
 * state-only projection defaults to 0 ("pre-turn HUD frame").
 */
export async function projectGameFrame(
  sessionId: string,
  opts?: { turn?: number }
): Promise<GameFrame | null> {
  const snapshot = buildGameSnapshot(sessionId);
  if (!snapshot) return null;

  let state: RawStateForFrames = {};
  try {
    const db = getDb(DB_PATH);
    const stateJson = getSessionState(db, sessionId);
    if (stateJson) state = JSON.parse(stateJson) as RawStateForFrames;
  } catch (err) {
    console.error("[Frames] failed to read raw session state", sessionId, err);
  }

  const location = await resolveLocation(snapshot.worldPackId, snapshot.currentLocationId);

  let combat: FrameCombat | undefined;
  if (snapshot.combat?.active) {
    const { combatants, round, currentTurnId } = snapshot.combat;
    combat = {
      round,
      enemies: combatants
        .filter((c) => c.isEnemy)
        .map((c) => {
          const raw = state.enemies?.[c.id];
          return {
            id: c.id,
            name: c.name,
            hp: c.hp,
            maxHp: c.maxHp,
            tier: raw?.threat ?? "standard",
            conditions: (raw?.conditions ?? []).map((cond) =>
              typeof cond === "string" ? cond : cond.name
            ),
            portraitUrl: raw?.images?.portrait?.url ?? null,
          };
        }),
      initiative: combatants.map((c) => ({
        id: c.id,
        name: c.name,
        isEnemy: c.isEnemy,
        active: c.id === currentTurnId,
      })),
    };
  }

  // The world's stress-spend switch rides on the frame, because standing
  // affordances are the client's to offer: a penalty-stress world gives
  // every character a tracker it can't spend (see GameFrame.stressSpends).
  // Its stress costs ride with it, so the push overlay and the flashback
  // chip price themselves from the world, not from the defaults.
  let stressSpends = BASE_FITD.stressSpends;
  let stressCosts = stressCostsFor(BASE_STRESS);
  try {
    const rules = (await createSqliteToolContext().getRules(
      state as unknown as SessionState
    )) as RulesContext;
    stressSpends = getFitd(rules).stressSpends;
    stressCosts = stressCostsFor(rules.rules.mechanics.stressConfig);
  } catch (err) {
    console.warn("[Frames] rules load failed, assuming the default layer", sessionId, err);
  }

  const turn = opts?.turn ?? 0;
  const frame: GameFrame = {
    id: `frame-${turn}-${randomUUID().slice(0, 8)}`,
    sessionId,
    turn,
    sceneType: combat ? "combat" : "exploration",
    location: location.name,
    image: location.sceneUrl
      ? {
          url: location.sceneUrl,
          status: "ready",
          ...(location.caption ? { caption: location.caption } : {}),
        }
      : { url: null, status: "none" },
    narration: "",
    party: snapshot.characters,
    // The frame is a player surface: hidden clocks (GM-state) stay
    // off it until the GM calls `reveal_clock`. The full clock list
    // remains on GameSnapshot for GM surfaces.
    clocks: snapshot.clocks.filter((c) => c.playerVisible),
    // Reveals belong to the turn that made them: the turn executor stamps
    // them. A state-only projection — including the re-served last beat
    // below — names none, so a reload stays static.
    revealedClockIds: [],
    leadsRevealed: [],
    time: snapshot.time,
    actions: [],
    stressSpends,
    stressCosts,
    allowFreeText: true,
    hints: [],
    ...(combat ? { combat } : {}),
  };

  // Re-serve the last played beat: GET /frame between turns must show
  // the story where it left off, with HUD fields refreshed from state.
  if (opts?.turn === undefined && state.worldState?.lastFrame) {
    const stored = GameFrameSchema.safeParse(state.worldState.lastFrame);
    if (stored.success) {
      const last = stored.data;
      frame.id = last.id;
      frame.turn = last.turn;
      frame.narration = last.narration;
      // The resolution beat survives a refresh — the outcome card (and
      // a still-open push offer) must not vanish between turns.
      frame.resolution = last.resolution;
      frame.hints = last.hints;
      frame.actions = !combat && last.sceneType === "combat" ? [] : last.actions;
      frame.allowFreeText = last.allowFreeText;
      frame.location = last.location ?? frame.location;
      // Only stored art with a URL is re-served. Anything else re-resolves
      // from pack and world media above. That includes a `pending` slot,
      // which a reload has no way to wait on (see the history route).
      // Current accepted edits apply to the live frame on reload. History
      // retains the immutable URL stored with each original beat.
      if (last.image.url && !location.accepted) frame.image = last.image;
      // Live combat (from current state) outranks stored bands.
      if (!combat) {
        // An out-of-band end_combat may leave a stored combat frame.
        // Keep its narration, but never resurrect combat without live state.
        frame.sceneType = last.sceneType === "combat" ? "exploration" : last.sceneType;
        frame.dialogue = last.dialogue;
        frame.shop = last.shop;
        frame.rest = last.rest;
      }
    }
  }

  // Strict at the boundary: a projection that doesn't satisfy the
  // contract is a bug here, not something for consumers to tolerate.
  return GameFrameSchema.parse(frame);
}
