/**
 * Game Loop State Sync
 *
 * Publishes atomic STATE_SYNC events to the event bus so all connected
 * clients receive consistent game state after each action.
 *
 * Key responsibilities:
 * - Build a full game snapshot from persisted session state
 * - Publish STATE_SYNC on the session state channel (all clients receive it).
 *   The broadcast snapshot is player-safe (no hidden characters); GM sockets
 *   get a per-socket GM snapshot in server.ts via `stateEventForRole`.
 * - Provide a per-client full-state send for reconnecting players
 */

/*
 * NOTE (2026-09-01): this directory no longer contains a game loop.
 * The March V2 turn engine that lived here — the action dispatcher,
 * tool registry, narrator, auto-mode and presence manager — was
 * deleted in the WS-C cleanup (handoffs/036). Nothing published to the
 * `session:*:action` channel it subscribed to, yet it was started on
 * every boot alongside the frame executor: two turn engines, one of
 * them unreachable.
 *
 * What survives is state projection: `buildGameSnapshot` here (used by
 * the frame projection and executor) and the turn-coordination types
 * in ./turns.ts. Renaming the directory to match is a follow-up.
 */

import { getDb, getSessionMeta, getSessionState } from "@mythxengine/storage";
import { getEventBus, Channels, createEvent, type BusEvent } from "../eventBus";
import type { ConnectionRole } from "../websocket/types";
import { DB_PATH } from "../../lib/data-paths";
import type { GameSnapshot } from "@mythxengine/types";

// ============================================================================
// Internal: SessionState shape (matches what the API route uses)
// ============================================================================

interface RawCharacter {
  id: string;
  name: string;
  hp?: { current?: number; max?: number } | number;
  maxHp?: number;
  conditions?: Array<{ name: string } | string>;
  stress?: { current: number; max: number };
  trauma?: Array<{ id: string; name: string; description?: string; acquiredAt?: string } | string>;
  hidden?: boolean;
  images?: { portrait?: { url: string } };
}

interface RawPlayer {
  characterId?: string;
}

interface RawDeadline {
  id: string;
  name: string;
  description?: string;
  expiresAt: { day: number; hour: number; minute: number };
  warnOnApproach?: boolean;
}

interface RawActiveClock {
  clockId: string;
  situationId?: string;
  name: string;
  doom?: string;
  currentStage?: number | null;
  totalStages?: number;
  paused?: boolean;
  playerVisible?: boolean;
  stages?: Array<{ id: string; name: string }>;
}

interface RawSessionState {
  worldPackId?: string;
  currentLocationId?: string;
  characters?: Record<string, RawCharacter>;
  enemies?: Record<string, RawCharacter>;
  players?: Record<string, RawPlayer>;
  combat?: {
    active?: boolean;
    round?: number;
    currentTurnId?: string;
    turnOrder?: string[];
  };
  gameTime?: { day?: number; hour?: number; minute?: number };
  deadlines?: RawDeadline[];
  activeClocks?: RawActiveClock[];
  /**
   * GM-only NPCs; their ids never reach a player snapshot (#1375). An entry
   * can be the only record of a combatant, so it carries a name and HP for
   * the GM snapshot (#1387).
   */
  hiddenNPCs?: Array<Pick<RawCharacter, "hp" | "maxHp"> & { id: string; name?: string }>;
}

/**
 * The slice of persisted session state that decides whether a combatant
 * is GM-only. Structural so the session GET route's own state type fits.
 */
export interface HiddenCombatantState {
  characters?: Record<string, { hidden?: boolean }>;
  enemies?: Record<string, { hidden?: boolean }>;
  hiddenNPCs?: Array<{ id: string }>;
}

/**
 * True when combatant `id` is GM-only: a character or enemy stored with
 * `hidden: true`, or an id listed in `hiddenNPCs` (#1375, #1381). Players
 * get no combatant entry for it and never see its id as the current turn.
 */
export function isHiddenCombatant(state: HiddenCombatantState, id: string): boolean {
  return (
    state.characters?.[id]?.hidden === true ||
    state.enemies?.[id]?.hidden === true ||
    (state.hiddenNPCs ?? []).some((npc) => npc.id === id)
  );
}

// ============================================================================
// Build snapshot from persisted state
// ============================================================================

/**
 * Read a character's or enemy's HP pair for the snapshot, normalized to
 * the range the frame's party and enemy rows accept (#1215): integers,
 * maxHp >= 1, 0 <= hp <= maxHp. The snapshot feeds `GameFrameSchema.parse`
 * in the frame projection, so a stored pair outside that range (over max,
 * fractional, negative — written before the tool inputs were bounded)
 * must not make every frame read for the session throw.
 *
 * A missing max falls back to `maxHp`, then to the current HP (as
 * `start_combat` defaults maxHp to hp) with a floor of 10.
 */
export function readHp(char: Pick<RawCharacter, "hp" | "maxHp"> | undefined): {
  hp: number;
  maxHp: number;
} {
  const finite = (n: number | undefined): number | undefined =>
    typeof n === "number" && Number.isFinite(n) ? n : undefined;
  // Stored JSON can hold `hp: null`, and `typeof null === "object"` — read
  // null as absent rather than dereferencing it.
  const raw: RawCharacter["hp"] | null = char?.hp;
  const obj = typeof raw === "object" && raw !== null ? raw : undefined;
  const current = finite(obj ? obj.current : typeof raw === "number" ? raw : undefined) ?? 0;
  const max = finite(obj?.max);
  const maxHp = Math.max(1, Math.round(max ?? finite(char?.maxHp) ?? Math.max(current, 10)));
  const hp = Math.min(maxHp, Math.max(0, Math.round(current)));
  return { hp, maxHp };
}

/**
 * Read an active clock's segment pair for the snapshot, normalized to the
 * range `ClockSnapshotSchema` accepts (#1221): integers, segments >= 1,
 * 0 <= filled <= segments. `currentStage` is 0-indexed (null/absent before
 * the clock starts ticking) and surfaces as `filled`, the count of stages
 * crossed. Like `readHp`, a stored value outside that range must not make
 * every frame read for the session throw.
 */
export function readClockSegments(
  clock: Pick<RawActiveClock, "currentStage" | "totalStages" | "stages">
): { segments: number; filled: number } {
  const finite = (n: number | null | undefined): number | undefined =>
    typeof n === "number" && Number.isFinite(n) ? n : undefined;
  const segments = Math.max(1, Math.round(finite(clock.totalStages) ?? clock.stages?.length ?? 4));
  const stage = finite(clock.currentStage);
  const filled = stage === undefined || stage < 0 ? 0 : Math.min(Math.round(stage) + 1, segments);
  return { segments, filled };
}

/**
 * Build a GameSnapshot from the current persisted session state.
 * Returns null if the session does not exist.
 *
 * The snapshot contains only the characters every connected client is
 * entitled to see: characters stored with `hidden: true` are GM-only and
 * are dropped here, server-side, because `publishStateSync` broadcasts
 * this snapshot to every client in the session (#1220). The client-side
 * getVisibleState() filter in GameStateContext only hides things in the
 * UI and is not a privacy boundary. The broadcast stays player-safe; GM
 * sockets get a per-socket GM snapshot (`buildGmGameSnapshot`, swapped in
 * by `stateEventForRole` in server.ts), so this builder has no option to
 * include hidden characters.
 */
export function buildGameSnapshot(sessionId: string): GameSnapshot | null {
  return buildSnapshot(sessionId, false);
}

/**
 * GM-only variant of `buildGameSnapshot`: the same snapshot, but with
 * characters stored as `hidden: true` included. Never broadcast this —
 * it is sent only to a GM socket, per socket, by server.ts (#1234).
 */
export function buildGmGameSnapshot(sessionId: string): GameSnapshot | null {
  return buildSnapshot(sessionId, true);
}

/**
 * Tailor a state-channel event for one socket. A STATE_SYNC bound for a
 * GM socket gets its player-safe snapshot replaced with the GM snapshot
 * (hidden characters included); every other event, and every event for
 * a player or shared socket, is returned unchanged. Falls back to the
 * original event when the GM snapshot cannot be built.
 */
export function stateEventForRole(
  event: BusEvent,
  role: ConnectionRole | undefined,
  sessionId: string
): BusEvent {
  if (event.type !== "STATE_SYNC" || role !== "gm") return event;
  const snapshot = buildGmGameSnapshot(sessionId);
  if (!snapshot) return event;
  return { ...event, payload: { snapshot } };
}

function buildSnapshot(sessionId: string, includeHidden: boolean): GameSnapshot | null {
  try {
    const db = getDb(DB_PATH);
    const meta = getSessionMeta(db, sessionId);
    const stateJson = getSessionState(db, sessionId);

    if (!meta || !stateJson) {
      return null;
    }

    const state = JSON.parse(stateJson) as RawSessionState;

    // Build character list — non-hidden characters only unless this is
    // the GM snapshot. Hidden ones are GM-only and must never reach a
    // player's browser (#1220).
    const visibleCharacters = Object.values(state.characters ?? {}).filter(
      (char) => includeHidden || char.hidden !== true
    );
    const characters = visibleCharacters.map((char) => {
      const { hp, maxHp } = readHp(char);
      // Stress + trauma flow through to the HUD via `character.stress`
      // and `character.trauma`. Without this, the snapshot's optional
      // fields are always undefined and the StressBar / TraumaBadge
      // wiring in HudBar / PartyPanel never renders.
      const stress =
        char.stress && typeof char.stress.current === "number"
          ? { current: char.stress.current, max: char.stress.max ?? 9 }
          : undefined;
      const trauma =
        Array.isArray(char.trauma) && char.trauma.length > 0
          ? char.trauma.map((t) =>
              typeof t === "string"
                ? { id: t, name: t, description: "", acquiredAt: "" }
                : {
                    id: t.id,
                    name: t.name,
                    description: t.description ?? "",
                    acquiredAt: t.acquiredAt ?? "",
                  }
            )
          : undefined;
      return {
        id: char.id,
        name: char.name,
        hp,
        maxHp,
        conditions: (char.conditions ?? []).map((c) => (typeof c === "string" ? c : c.name)),
        isPlayer: Object.values(state.players ?? {}).some((p) => p.characterId === char.id),
        portraitUrl: char.images?.portrait?.url ?? null,
        ...(stress ? { stress } : {}),
        ...(trauma ? { trauma } : {}),
      };
    });

    // Build combat snapshot
    const sessionCombat = state.combat;
    // Hidden characters, hidden enemies and hidden NPCs are GM-only in
    // combat too: the player snapshot carries no combatant entry for them,
    // and their id never surfaces as the current turn (#1375, #1381).
    const isHiddenFromCaller = (id: string): boolean =>
      !includeHidden && isHiddenCombatant(state, id);
    const currentTurnId = sessionCombat?.currentTurnId ?? null;
    const combat = sessionCombat?.active
      ? {
          active: true,
          round: sessionCombat.round ?? 1,
          currentTurnId:
            currentTurnId !== null && isHiddenFromCaller(currentTurnId) ? null : currentTurnId,
          combatants: (sessionCombat.turnOrder ?? []).flatMap((id: string, index: number) => {
            if (isHiddenFromCaller(id)) return [];
            // A hidden NPC can live only in hiddenNPCs; resolve it there too
            // so the GM snapshot shows its real name and HP (#1387). The
            // player snapshot never reaches this line for it (filtered above).
            const char =
              state.characters?.[id] ??
              state.enemies?.[id] ??
              state.hiddenNPCs?.find((npc) => npc.id === id);
            const isEnemy = id in (state.enemies ?? {});
            const { hp, maxHp } = readHp(char);
            return [
              {
                id,
                name: char?.name ?? id,
                hp,
                maxHp,
                initiative: (sessionCombat.turnOrder?.length ?? 0) - index,
                isEnemy,
              },
            ];
          }),
        }
      : null;

    const gameTime = state.gameTime;
    const day = gameTime?.day ?? 1;
    const hour = gameTime?.hour ?? 8;
    const minute = gameTime?.minute ?? 0;

    // Project active deadlines into a HUD-friendly shape with a
    // pre-computed minutesRemaining. Cheaper than re-projecting in the
    // client on every render — and the time at snapshot-build is the
    // canonical "now" for this turn anyway.
    const currentMinutes = day * 24 * 60 + hour * 60 + minute;
    const deadlines = (state.deadlines ?? []).map((d) => {
      const exp = d.expiresAt;
      const expMinutes = exp.day * 24 * 60 + exp.hour * 60 + exp.minute;
      return {
        id: d.id,
        name: d.name,
        description: d.description ?? "",
        minutesRemaining: expMinutes - currentMinutes,
        warnOnApproach: d.warnOnApproach ?? true,
      };
    });

    // Project active situation clocks for the QUESTS tab. `currentStage`
    // is 0-indexed and null before the clock starts ticking; we surface
    // it as `filled` (count of stages crossed) so ClockDisplay /
    // ClockList can render directly. Without this, a reconnecting client
    // sees no clocks until the next CLOCK_TICKED event fires.
    const clocks = (state.activeClocks ?? []).map((c) => {
      const { segments, filled } = readClockSegments(c);
      return {
        id: c.clockId,
        name: c.name,
        segments,
        filled,
        type: "countdown" as const,
        ...(c.situationId ? { situationId: c.situationId } : {}),
        ...(c.doom ? { doom: c.doom } : {}),
        paused: c.paused ?? false,
        // GM surfaces keep all clocks; player surfaces (the game
        // frame) filter to playerVisible === true.
        playerVisible: c.playerVisible ?? false,
      };
    });

    const snapshot: GameSnapshot = {
      sessionId: meta.id,
      worldPackId: meta.world_pack_id ?? state.worldPackId ?? null,
      currentLocationId: state.currentLocationId ?? null,
      characters,
      combat,
      time: {
        day,
        hour,
        minute,
        formatted: `Day ${day}, ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      },
      deadlines,
      clocks,
      lastUpdated: meta.updated_at ?? new Date().toISOString(),
    };

    return snapshot;
  } catch (err) {
    console.error("[Sync] Failed to build game snapshot for session", sessionId, err);
    return null;
  }
}

// ============================================================================
// Publish atomic state sync to all session clients
// ============================================================================

/**
 * Publish a STATE_SYNC event containing the full current game snapshot.
 *
 * Called by the game loop after each tool execution so all connected clients
 * receive an atomic, consistent view of the game state. The event is published
 * to the session state channel which the WS adapter fans out to all clients.
 *
 * @param sessionId - The session to sync
 */
export function publishStateSync(sessionId: string): void {
  const snapshot = buildGameSnapshot(sessionId);
  if (!snapshot) {
    console.warn("[Sync] Cannot publish STATE_SYNC — session not found:", sessionId);
    return;
  }

  const eventBus = getEventBus();
  const channel = Channels.state(sessionId);

  eventBus.publish(
    channel,
    createEvent("STATE_SYNC", channel, { snapshot }, { type: "server" }, sessionId)
  );

  console.log("[Sync] Published STATE_SYNC for session", sessionId);
}
