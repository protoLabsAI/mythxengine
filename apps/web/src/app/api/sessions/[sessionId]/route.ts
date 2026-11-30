import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, getSessionState, getSessionMeta } from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { requireHost } from "@/lib/session-auth";

// Role type for state filtering
type StateRole = "gm" | "player" | "shared";

// Query params validation schema
const QueryParamsSchema = z.object({
  role: z.enum(["gm", "player", "shared"]).optional().default("shared"),
  actorId: z.string().optional(),
});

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

  // Parse and validate query params
  const url = new URL(request.url);
  const searchParams = Object.fromEntries(url.searchParams.entries());

  const parseResult = QueryParamsSchema.safeParse(searchParams);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { role: roleParam, actorId } = parseResult.data;

  // TODO: SECURITY - Currently trusting client-supplied role/actorId
  // This should be replaced with server-side authentication:
  // 1. Get authenticated user from session
  // 2. Look up user's membership in this session
  // 3. Derive role from membership (host = gm, member = player)
  // 4. Derive actorId from user's assigned character
  // 5. Enforce ACL before including GM-only or player-private sections
  const role: StateRole = roleParam;

  try {
    const db = getDb(DB_PATH);

    // Fetch session metadata and state from SQLite
    const meta = getSessionMeta(db, sessionId);
    const stateJson = getSessionState(db, sessionId);

    if (!meta || !stateJson) {
      // Session doesn't exist yet - return empty state
      return NextResponse.json({
        session: null,
        gameSnapshot: null,
      });
    }

    const state = JSON.parse(stateJson) as SessionState;

    // Build a game snapshot from the session data with role-based filtering
    const allCharacters = Object.values(state.characters ?? {});

    // Filter characters based on role
    const visibleCharacters =
      role === "gm"
        ? allCharacters // GM sees all
        : allCharacters.filter((char) => !char.hidden); // Others don't see hidden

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
    const combat = sessionCombat?.active
      ? {
          active: true,
          round: sessionCombat.round ?? 1,
          currentTurnId: sessionCombat.currentTurnId ?? null,
          combatants: (sessionCombat.turnOrder ?? []).map((id: string, index: number) => {
            const char = state.characters?.[id] ?? state.enemies?.[id];
            const isEnemy = id in (state.enemies ?? {});
            const hpValue = char?.hp;
            const hp = typeof hpValue === "object" ? (hpValue?.current ?? 0) : (hpValue ?? 0);
            const maxHp = typeof hpValue === "object" ? (hpValue?.max ?? 10) : (char?.maxHp ?? 10);
            return {
              id,
              name: char?.name ?? id,
              hp,
              maxHp,
              initiative: (sessionCombat.turnOrder?.length ?? 0) - index,
              isEnemy,
            };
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

    return NextResponse.json({
      session: {
        id: meta.id,
        name: meta.name ?? `Session ${meta.id.slice(0, 8)}`,
        worldPackId: meta.world_pack_id ?? state.worldPackId,
      },
      gameSnapshot,
      playMode: state.playMode ?? "interactive",
    });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}] Error:`, err);
    // Return empty state on error
    return NextResponse.json({
      session: null,
      gameSnapshot: null,
    });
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
