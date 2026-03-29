import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, getSessionState, sessionExists, getWorldCompiled } from "@rpg-mcp/storage";

import { DB_PATH } from "@/lib/data-paths";
import { getSessionManager } from "@/lib/sqlite-tool-context";

/**
 * POST request body validation schema
 */
const CreateCharacterSchema = z.object({
  name: z.string().min(1).max(100),
  archetypeId: z.string().min(1),
  isPlayer: z.boolean().default(true),
  playstyle: z.enum(["tactical", "roleplay", "cautious", "reckless"]).optional(),
  /** If true, only create the character record — don't touch players.
   *  Used by multiplayer lobby where player records already exist. */
  characterOnly: z.boolean().optional(),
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

    // Validate request body
    const parseResult = CreateCharacterSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parseResult.error.issues },
        { status: 400 }
      );
    }

    const { name, archetypeId, isPlayer, playstyle, characterOnly } = parseResult.data;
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

    // Try to fetch archetype data from the world pack
    let archetypeData: {
      starting?: {
        abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
        hp?: number;
        maxHp?: number;
      };
      description?: string;
      tagline?: string;
    } | null = null;

    const worldPackId = session.worldPackId;
    if (worldPackId) {
      const compiledJson = getWorldCompiled(db, worldPackId);
      if (compiledJson) {
        try {
          const compiled = JSON.parse(compiledJson) as {
            archetypes?: Record<
              string,
              {
                starting?: {
                  abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
                  hp?: number;
                  maxHp?: number;
                };
                description?: string;
                tagline?: string;
              }
            >;
          };

          if (compiled?.archetypes?.[archetypeId]) {
            archetypeData = compiled.archetypes[archetypeId];
          }
        } catch {
          // ignore parse errors
        }
      }
    }

    // Build character sheet from archetype data
    const starting = archetypeData?.starting;
    const abilities = starting?.abilities ?? {};
    const hp = starting?.hp ?? 10;
    const maxHp = starting?.maxHp ?? hp;

    const characterId = crypto.randomUUID();

    // Update session state with the new character
    const existingCharacters = session.characters ?? {};
    const existingPlayers = session.players ?? {};

    // Add character to session (cast to any for flexible character shape)
    const newCharacter = {
      id: characterId,
      name,
      archetypeId,
      hp: { current: hp, max: maxHp },
      abilities: {
        STR: abilities.STR ?? 0,
        AGI: abilities.AGI ?? 0,
        WIT: abilities.WIT ?? 0,
        CON: abilities.CON ?? 0,
      },
      conditions: [],
      flags: [],
      skills: {},
      specialAbilities: [],
      equipment: { worn: {}, carried: [] },
      personality: {},
      background: "",
      stress: { current: 0, max: 9, trauma: [] },
    };

    const updatedCharacters = {
      ...existingCharacters,
      [characterId]: newCharacter,
    };

    // Build players update — skip if characterOnly (multiplayer lobby flow
    // where player records are managed separately via join + token endpoints)
    let updatedPlayers = existingPlayers;

    if (!characterOnly) {
      updatedPlayers = { ...existingPlayers };

      // Auto-create GM player record if it doesn't exist
      if (!updatedPlayers["gm"]) {
        updatedPlayers["gm"] = {
          role: "gm",
          controlType: "ai",
        } as (typeof updatedPlayers)[string];
      }

      const now = new Date().toISOString();
      if (isPlayer) {
        // Human player character
        updatedPlayers[characterId] = {
          id: characterId,
          name,
          role: "pc" as const,
          controlType: "human" as const,
          characterId,
          status: "active" as const,
          joinedAt: now,
          lastActiveAt: now,
        };
      } else {
        // AI party member — create player record with aiPersona
        const personalityNotes = archetypeData?.description || archetypeData?.tagline || "";
        updatedPlayers[characterId] = {
          id: characterId,
          name,
          role: "pc" as const,
          controlType: "ai" as const,
          characterId,
          status: "active" as const,
          joinedAt: now,
          lastActiveAt: now,
          aiPersona: {
            playstyle:
              (playstyle as "tactical" | "roleplay" | "cautious" | "reckless") || "tactical",
            talkativeness: 5,
            personalityNotes,
          },
        };
      }
    }

    // Save updated session state
    const updatedSession = {
      ...session,
      characters: updatedCharacters as typeof session.characters,
      ...(characterOnly ? {} : { players: updatedPlayers as typeof session.players }),
    };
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
