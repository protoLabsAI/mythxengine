import { NextResponse } from "next/server";
import { z } from "zod";
import { formatRelativeTime } from "@/lib/date-utils";
import { getDb, listSessionsMeta, getSessionState, getWorldMeta } from "@mythxengine/storage";
import { createEmptySession, SessionAlreadyExistsError } from "@mythxengine/types";

import { DB_PATH } from "@/lib/data-paths";
import { getSessionManager } from "@/lib/sqlite-tool-context";

/**
 * Generate a unique 6-character alphanumeric join code.
 * Excludes visually ambiguous characters: 0, O, I, 1, L.
 * Retries up to 5 times to avoid collisions.
 */
function generateUniqueJoinCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const db = getDb(DB_PATH);

  for (let attempt = 0; attempt < 5; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    // Check for collision
    const existing = db
      .prepare("SELECT id FROM sessions WHERE json_extract(state, '$.worldState.joinCode') = ?")
      .get(code);
    if (!existing) return code;
  }

  // Fallback — 31^6 code space makes collision extremely unlikely
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Query parameter validation schema
 */
const QuerySchema = z.object({
  status: z.enum(["active", "paused", "completed"]).optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
});

/**
 * POST request body validation schema
 */
const CreateSessionSchema = z.object({
  sessionId: z.string().uuid(),
  name: z.string().min(1).max(100),
  worldPackId: z.string().min(1),
});

/**
 * GET /api/sessions
 * List all sessions, optionally filtered by status
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);

    // Validate query parameters
    const queryResult = QuerySchema.safeParse({
      status: url.searchParams.get("status") ?? undefined,
      limit: url.searchParams.get("limit") ?? 50,
    });

    if (!queryResult.success) {
      return NextResponse.json(
        { error: "Invalid query parameters", details: queryResult.error.issues },
        { status: 400 }
      );
    }

    const { limit } = queryResult.data;
    const db = getDb(DB_PATH);
    const rows = listSessionsMeta(db, { limit });

    /**
     * The slice of persisted session state the list endpoint reads. Kept
     * local and narrow on purpose — this route only summarises.
     */
    interface SessionStateForList {
      players?: Record<string, unknown>;
      worldState?: Record<string, unknown> & { joinCode?: string; frameTurn?: number };
      currentLocationId?: string;
      characters?: Record<
        string,
        {
          name?: string;
          hp?: { current?: number; max?: number };
          stress?: { current?: number; max?: number };
        }
      >;
    }

    /** Save-slot summary shown on the Continue screen. */
    interface RunSummary {
      turn: number;
      characterName: string | null;
      hp: number | null;
      maxHp: number | null;
      stress: number | null;
      maxStress: number | null;
      locationId: string | null;
    }

    // Transform to API response format
    const sessions = rows.map((row) => {
      // Parse state JSON to get player count + join code
      let playerCount = 0;
      let joinCode: string | undefined;
      let run: RunSummary | null = null;
      const stateJson = getSessionState(db, row.id);
      if (stateJson) {
        try {
          const state = JSON.parse(stateJson) as SessionStateForList;
          playerCount = Object.keys(state.players ?? {}).length;
          joinCode = state.worldState?.joinCode as string | undefined;

          // Save-slot summary for the Continue screen. Parsed from the
          // state we already loaded — no extra reads. The first
          // character is the PC (AI companions are appended after it).
          const pc = Object.values(state.characters ?? {})[0];
          run = {
            turn: typeof state.worldState?.frameTurn === "number" ? state.worldState.frameTurn : 0,
            characterName: pc?.name ?? null,
            hp: pc?.hp?.current ?? null,
            maxHp: pc?.hp?.max ?? null,
            stress: pc?.stress?.current ?? null,
            maxStress: pc?.stress?.max ?? null,
            locationId: state.currentLocationId ?? null,
          };
        } catch {
          // ignore parse errors
        }
      }

      // Look up human-readable world pack name
      let worldName = "Unknown World";
      if (row.world_pack_id) {
        const worldMeta = getWorldMeta(db, row.world_pack_id);
        worldName = worldMeta?.name ?? row.world_pack_id;
      }

      return {
        id: row.id,
        name: row.name ?? `Session ${row.id.slice(0, 8)}`,
        worldName,
        worldPackId: row.world_pack_id,
        playerCount,
        maxPlayers: 5, // Default max players
        status: "active", // SQLite rows don't have a status column; default to active
        lastActivity: formatRelativeTime(row.updated_at),
        joinable: !!joinCode,
        joinCode,
        run,
      };
    });

    return NextResponse.json({
      sessions,
      total: sessions.length,
    });
  } catch (err) {
    console.error("[/api/sessions] Error:", err);
    return NextResponse.json({ error: "Failed to fetch sessions", sessions: [] }, { status: 500 });
  }
}

/**
 * POST /api/sessions
 * Create a new session
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Validate request body
    const parseResult = CreateSessionSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const { sessionId, name, worldPackId } = parseResult.data;

    const session = createEmptySession(sessionId, name);
    session.worldPackId = worldPackId;

    // Generate join code for multiplayer invite support
    const joinCode = generateUniqueJoinCode();
    session.worldState = {
      ...(session.worldState as Record<string, unknown>),
      joinCode,
    };

    // The shared manager, so the process-wide cache learns about the new
    // session, and create() rather than an existence check plus a write:
    // the primary key rejects the second of two concurrent creators,
    // where the check-then-write let it overwrite the first.
    try {
      await getSessionManager().create(session);
    } catch (err) {
      if (err instanceof SessionAlreadyExistsError) {
        return NextResponse.json({ error: "Session already exists" }, { status: 409 });
      }
      throw err;
    }

    return NextResponse.json({
      sessionId,
      name,
      worldPackId,
      joinCode,
    });
  } catch (err) {
    console.error("[/api/sessions POST] Error:", err);
    return NextResponse.json({ error: "Failed to create session" }, { status: 500 });
  }
}
