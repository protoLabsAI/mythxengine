import { NextResponse } from "next/server";
import { getDb, getSessionState, getSessionMeta } from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { requireHost } from "@/lib/session-auth";
import { getSessionFromRequest } from "@/lib/session-token";
import { isHiddenCombatant } from "@/server/game-loop/sync";

// Role type for state filtering
type StateRole = "gm" | "player" | "shared";

// The snapshot is filtered per caller, so it must never be cached.
const NO_STORE = { "Cache-Control": "no-store" };

// Types for session data parsing
interface SessionCharacter {
  id: string;
  name: string;
  hp?: { current?: number; max?: number } | number;
  maxHp?: number;
  conditions?: Array<{ name: string } | string>;
  hidden?: boolean; // GM-only flag
  images?: { portrait?: { url?: string } };
}

interface SessionPlayer {
  characterId?: string;
}

interface SessionState {
  worldPackId?: string;
  characters?: Record<string, SessionCharacter>;
  enemies?: Record<string, SessionCharacter>;
  players?: Record<string, SessionPlayer>;
  combat?: {
    active?: boolean;
    round?: number;
    currentTurnId?: string;
    turnOrder?: string[];
  };
  gameTime?: { day?: number; hour?: number; minute?: number };
  // GM-only data
  gmNotes?: string[];
  hiddenNPCs?: SessionCharacter[];
  upcomingEvents?: Array<{ id: string; name: string; trigger: string }>;
  // Player private data (keyed by actorId)
  playerPrivate?: Record<
    string,
    {
      privateInventory?: Array<{ id: string; name: string; secret?: string }>;
      secretGoals?: string[];
      personalNotes?: string[];
    }
  >;
  // Play mode
  playMode?: "interactive" | "auto";
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  // Role and actorId come from the signed session cookie, never the
  // query string (#1360). The host sees the GM view; any other member of
  // this session sees their own character's private state; no identity,
  // or an identity for another session, gets the shared view (the lobby
  // reads this route before the caller has joined).
  const identity = await getSessionFromRequest(request);
  const member = identity && identity.sessionId === sessionId ? identity : null;
  const role: StateRole = member ? (member.isHost ? "gm" : "player") : "shared";
  const actorId = member && !member.isHost ? member.characterId : undefined;

  try {
    const db = getDb(DB_PATH);

    // Fetch session metadata and state from SQLite
    const meta = getSessionMeta(db, sessionId);
    const stateJson = getSessionState(db, sessionId);

    if (!meta || !stateJson) {
      // Session doesn't exist yet - return empty state
      return NextResponse.json(
        {
          session: null,
          gameSnapshot: null,
        },
        { headers: NO_STORE }
      );
    }

    const state = JSON.parse(stateJson) as SessionState;

    // Build a game snapshot from the session data with role-based filtering
    const allCharacters = Object.values(state.characters ?? {});

    // Filter characters based on role
    const visibleCharacters =
      role === "gm"
        ? allCharacters // GM sees all
        : allCharacters.filter((char) => char.hidden !== true); // Others don't see hidden

    const characters = visibleCharacters.map((char) => {
      const hpValue = typeof char.hp === "object" ? char.hp : { current: char.hp, max: char.maxHp };
      return {
        id: char.id,
        name: char.name,
        hp: hpValue?.current ?? 0,
        maxHp: hpValue?.max ?? char.maxHp ?? 10,
        conditions: (char.conditions ?? []).map((c) => (typeof c === "string" ? c : c.name)),
        isPlayer: Object.values(state.players ?? {}).some((p) => p.characterId === char.id),
        portraitUrl: char.images?.portrait?.url ?? null,
      };
    });

    const sessionCombat = state.combat;
    // A hidden character, hidden enemy or hidden NPC is GM-only in combat
    // too: non-GM callers get no combatant entry for it, and its id never
    // leaks as the current turn (#1369, #1375, #1381).
    const isHiddenFromCaller = (id: string): boolean =>
      role !== "gm" && isHiddenCombatant(state, id);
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
            // so the GM sees its real name and HP (#1385). Non-GM callers
            // never reach this line for it (isHiddenFromCaller above).
            const char: SessionCharacter | undefined =
              state.characters?.[id] ??
              state.enemies?.[id] ??
              state.hiddenNPCs?.find((npc) => npc.id === id);
            const isEnemy = id in (state.enemies ?? {});
            const hpValue = char?.hp;
            const hp = typeof hpValue === "object" ? (hpValue?.current ?? 0) : (hpValue ?? 0);
            const maxHp = typeof hpValue === "object" ? (hpValue?.max ?? 10) : (char?.maxHp ?? 10);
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

    // Build base game snapshot
    const gameSnapshot: Record<string, unknown> = {
      sessionId: meta.id,
      worldPackId: meta.world_pack_id ?? state.worldPackId ?? null,
      characters,
      combat,
      time: {
        day: gameTime?.day ?? 1,
        hour: gameTime?.hour ?? 8,
        minute: gameTime?.minute ?? 0,
        formatted: `Day ${gameTime?.day ?? 1}, ${String(gameTime?.hour ?? 8).padStart(2, "0")}:${String(gameTime?.minute ?? 0).padStart(2, "0")}`,
      },
      lastUpdated: meta.updated_at ?? new Date().toISOString(),
    };

    // Include GM-only state if role is GM
    if (role === "gm") {
      gameSnapshot.gm = {
        secretNotes: state.gmNotes ?? [],
        hiddenNPCs: (state.hiddenNPCs ?? []).map((npc) => {
          const hpValue = typeof npc.hp === "object" ? npc.hp : { current: npc.hp, max: npc.maxHp };
          return {
            id: npc.id,
            name: npc.name,
            hp: hpValue?.current ?? 0,
            maxHp: hpValue?.max ?? npc.maxHp ?? 10,
            conditions: (npc.conditions ?? []).map((c) => (typeof c === "string" ? c : c.name)),
            isPlayer: false,
            portraitUrl: npc.images?.portrait?.url ?? null,
          };
        }),
        upcomingEvents: state.upcomingEvents ?? [],
        hiddenClocks: [], // TODO: Add hidden clocks support
      };
    }

    // Include player-specific private state if role is player and actorId matches
    if (role === "player" && actorId && state.playerPrivate?.[actorId]) {
      gameSnapshot.playerPrivate = state.playerPrivate[actorId];
    }

    return NextResponse.json(
      {
        session: {
          id: meta.id,
          name: meta.name ?? `Session ${meta.id.slice(0, 8)}`,
          worldPackId: meta.world_pack_id ?? state.worldPackId,
        },
        gameSnapshot,
        playMode: state.playMode ?? "interactive",
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}] Error:`, err);
    return NextResponse.json(
      { error: "Failed to load session" },
      { status: 500, headers: NO_STORE }
    );
  }
}

/**
 * DELETE /api/sessions/:sessionId
 *
 * Removes the session. Same operation the MCP `delete_session` tool
 * performs, exposed on the web surface so the frame play surface and
 * test harnesses can tear down sessions they create. 404 on unknown
 * id so callers can distinguish "already gone" from success.
 *
 * Host-only: the caller must hold this session's host identity cookie
 * (401 without one or with another session's, 403 for a non-host). Auth
 * runs before the existence check so an unauthenticated caller cannot
 * probe which session ids exist.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireHost(request, sessionId);
  if ("response" in auth) return auth.response;

  const db = getDb(DB_PATH);
  if (!getSessionMeta(db, sessionId)) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  await getSessionManager().delete(sessionId);

  return NextResponse.json({ ok: true, sessionId });
}
