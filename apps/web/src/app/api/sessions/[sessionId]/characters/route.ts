import { addSessionCharacter } from "@/server/sessions/character";
import { hasSetupOwner, setupCharacterResponse } from "@/server/sessions/setup";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, getSessionState, sessionExists } from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";
import { getSessionManager } from "@/lib/sqlite-tool-context";

/**
 * POST request body validation schema
 */
const CreateCharacterSchema = z.object({
  /**
   * Client-chosen id. Makes creation exclusive, like POST /api/sessions:
   * a retry that re-sends the id gets 409 instead of a duplicate
   * character. Omitted, the server picks one.
   */
  characterId: z.string().uuid().optional(),
  name: z.string().min(1).max(100),
  archetypeId: z.string().min(1),
  isPlayer: z.boolean().default(true),
  playstyle: z.enum(["tactical", "roleplay", "cautious", "reckless"]).optional(),
});

/**
 * GET /api/sessions/[sessionId]/characters
 * List all characters in a session
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  try {
    const db = getDb(DB_PATH);

    // Characters are embedded in session state
    const stateJson = getSessionState(db, sessionId);
    if (!stateJson) {
      return NextResponse.json({ characters: [] });
    }

    const state = JSON.parse(stateJson) as {
      characters?: Record<
        string,
        {
          id: string;
          name: string;
          archetypeId?: string;
          hp?: { current?: number; max?: number };
          abilities?: Record<string, number>;
          conditions?: unknown[];
          flags?: string[];
        }
      >;
      players?: Record<string, { characterId?: string; type?: string }>;
    };

    const characters = Object.values(state.characters ?? {}).map((char) => ({
      characterId: char.id,
      sessionId,
      name: char.name,
      archetypeId: char.archetypeId,
      isPlayer: Object.values(state.players ?? {}).some((p) => p.characterId === char.id),
      sheet: {
        hp: char.hp ?? { current: 10, max: 10 },
        abilities: char.abilities ?? {},
        inventory: [],
        conditions: char.conditions ?? [],
        flags: char.flags ?? [],
      },
    }));

    return NextResponse.json({ characters });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}/characters GET] Error:`, err);
    return NextResponse.json(
      { error: "Failed to fetch characters", characters: [] },
      { status: 500 }
    );
  }
}

/**
 * POST /api/sessions/[sessionId]/characters
 * Create a new character in a session
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  try {
    const body = await request.json();
    if (hasSetupOwner(request)) return setupCharacterResponse(request, sessionId, body);

    // Validate request body
    const parseResult = CreateCharacterSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const { name, archetypeId, isPlayer, playstyle } = parseResult.data;
    const characterId = parseResult.data.characterId ?? crypto.randomUUID();
    const db = getDb(DB_PATH);

    // Check if session exists
    if (!sessionExists(db, sessionId)) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Load session state — use shared singleton to avoid stale cache reads
    const manager = getSessionManager();
    const session = await manager.get(sessionId);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // The id names both the character and its player record; either being
    // taken means this character (or somebody else's) already exists.
    if (session.characters?.[characterId] || session.players?.[characterId]) {
      return NextResponse.json({ error: "Character already exists" }, { status: 409 });
    }

    const updatedSession = addSessionCharacter(db, session, {
      characterId,
      name,
      archetypeId,
      isPlayer,
      playstyle,
    });
    await manager.save(updatedSession);

    return NextResponse.json({
      characterId,
      sessionId,
      name,
      archetypeId,
      isPlayer,
    });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}/characters POST] Error:`, err);
    return NextResponse.json({ error: "Failed to create character" }, { status: 500 });
  }
}
