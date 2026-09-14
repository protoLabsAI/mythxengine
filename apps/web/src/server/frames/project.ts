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

import { randomUUID } from "node:crypto";
import { getDb, getSessionState, getWorldCompiled } from "@mythxengine/storage";
import {
  GameFrameSchema,
  type FrameCombat,
  type FrameEnemyTier,
  type GameFrame,
} from "@mythxengine/types";
import { buildGameSnapshot } from "../game-loop/sync";
import { getWorldMediaManager } from "../../lib/sqlite-tool-context";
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

/**
 * Art role preference, shared by both lookup sources. Bundled packs ship
 * location art under `portrait` only; without the fallback their frames
 * render imageless despite having pack art.
 */
const SCENE_ROLES = ["scene", "banner", "portrait"] as const;

async function resolveLocation(
  worldPackId: string | null,
  locationId: string | null
): Promise<{ name: string | null; sceneUrl: string | null; caption?: string }> {
  if (!worldPackId || !locationId) return { name: null, sceneUrl: null };

  let name: string | null = null;
  let sceneUrl: string | null = null;
  let caption: string | undefined;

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
        for (const role of SCENE_ROLES) {
          const img = loc.images?.[role];
          if (img?.url) {
            sceneUrl = img.url;
            caption = img.alt;
            break;
          }
        }
      }
    }
  } catch (err) {
    console.error("[Frames] compiled location lookup failed", { worldPackId, locationId }, err);
  }

  // Second source: the world-media manifest. Art generated AFTER the pack
  // was compiled (the entity image endpoints, `generate_scene_image`)
  // lands here and never makes it into the compiled JSON `images` field.
  // The chat path's scene card always read this store, so the same pack
  // showed art in chat and `status: "none"` on the frame — the source
  // divergence called out in docs/frame-loop-audit.md §3.
  if (!sceneUrl) {
    try {
      const entries = await getWorldMediaManager().listByEntity(
        worldPackId,
        "location",
        locationId
      );
      const match =
        SCENE_ROLES.map((role) => entries.find((e) => e.role === role)).find(Boolean) ?? entries[0];
      if (match) {
        // MediaEntry carries no alt text, so the caption stays whatever
        // the compiled pack supplied (usually nothing on this path).
        sceneUrl = `/api/media/world/${worldPackId}/${match.filename}`;
      }
    } catch (err) {
      console.error("[Frames] world-media lookup failed", { worldPackId, locationId }, err);
    }
  }

  return { name, sceneUrl, ...(caption ? { caption } : {}) };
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
    time: snapshot.time,
    actions: [],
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
      if (last.image.url) frame.image = last.image;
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
