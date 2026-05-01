import { NextResponse } from "next/server";
import { z } from "zod";
import { formatRelativeTime } from "@/lib/date-utils";
import {
  getDb,
  listSessionsMeta,
  getSessionState,
  getWorldMeta,
  sessionExists,
  SqliteSessionManager,
} from "@mythxengine/storage";
import { createEmptySession } from "@mythxengine/types";

import { DB_PATH } from "@/lib/data-paths";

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

    // Transform to API response format
    const sessions = rows.map((row) => {
      // Parse state JSON to get player count + join code
      let playerCount = 0;
      let joinCode: string | undefined;
      const stateJson = getSessionState(db, row.id);
      if (stateJson) {
        try {
          const state = JSON.parse(stateJson) as {
            players?: Record<string, unknown>;
            worldState?: Record<string, unknown>;
          };
          playerCount = Object.keys(state.players ?? {}).length;
          joinCode = state.worldState?.joinCode as string | undefined;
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
    const db = getDb(DB_PATH);

    // Check if session already exists
    if (sessionExists(db, sessionId)) {
      return NextResponse.json({ error: "Session already exists" }, { status: 409 });
    }

    // Create the session via SqliteSessionManager
    const manager = new SqliteSessionManager(db);
    const session = createEmptySession(sessionId, name);
    session.worldPackId = worldPackId;

    // Generate join code for multiplayer invite support
    const joinCode = generateUniqueJoinCode();
    session.worldState = {
      ...(session.worldState as Record<string, unknown>),
      joinCode,
    };

    await manager.save(session);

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
