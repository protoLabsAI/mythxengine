import { NextResponse } from "next/server";
import { getPayload } from "payload";
import { z } from "zod";
import config from "@/payload.config";

/**
 * POST request body validation schema
 */
const CreateCharacterSchema = z.object({
  name: z.string().min(1).max(100),
  archetypeId: z.string().min(1),
  isPlayer: z.boolean().default(true),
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
    const payload = await getPayload({ config });

    const result = await payload.find({
      collection: "characters",
      where: { sessionId: { equals: sessionId } },
      limit: 100,
    });

    const characters = result.docs.map((doc) => ({
      characterId: doc.characterId,
      sessionId: doc.sessionId,
      name: doc.name,
      archetypeId: doc.archetypeId,
      isPlayer: doc.isPlayer,
      sheet: doc.sheet,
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

    const { name, archetypeId, isPlayer } = parseResult.data;
    const payload = await getPayload({ config });

    // Check if session exists
    const sessionResult = await payload.find({
      collection: "sessions",
      where: { sessionId: { equals: sessionId } },
      limit: 1,
    });

    if (sessionResult.docs.length === 0) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    const session = sessionResult.docs[0];

    // Try to fetch archetype data from the world pack
    let archetypeData: {
      starting?: {
        abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
        hp?: number;
        maxHp?: number;
      };
    } | null = null;

    if (session.worldPackId) {
      const worldResult = await payload.find({
        collection: "worlds",
        where: { packId: { equals: session.worldPackId } },
        limit: 1,
      });

      if (worldResult.docs.length > 0) {
        const world = worldResult.docs[0];
        const compiled = world.compiled as {
          archetypes?: Record<string, {
            starting?: {
              abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
              hp?: number;
              maxHp?: number;
            };
          }>;
        } | null;

        if (compiled?.archetypes?.[archetypeId]) {
          archetypeData = compiled.archetypes[archetypeId];
        }
      }
    }

    // Build character sheet from archetype data
    const starting = archetypeData?.starting;
    const abilities = starting?.abilities ?? {};
    const hp = starting?.hp ?? 10;
    const maxHp = starting?.maxHp ?? hp;

    const characterId = crypto.randomUUID();

    // Create the character
    const character = await payload.create({
      collection: "characters",
      data: {
        characterId,
        sessionId,
        name,
        archetypeId,
        isPlayer,
        sheet: {
          hp: { current: hp, max: maxHp },
          abilities: {
            STR: abilities.STR ?? 0,
            AGI: abilities.AGI ?? 0,
            WIT: abilities.WIT ?? 0,
            CON: abilities.CON ?? 0,
          },
          inventory: [],
          conditions: [],
          flags: [],
        },
      },
    });

    // Also update the session state to include the character
    // Preserve ALL existing state fields to avoid losing data
    const sessionState = (session.state ?? {}) as Record<string, unknown>;
    const existingCharacters = (sessionState.characters ?? {}) as Record<string, unknown>;
    const existingPlayers = (sessionState.players ?? {}) as Record<string, unknown>;

    const updatedCharacters = {
      ...existingCharacters,
      [characterId]: {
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
      },
    };

    // If player character, also add to players
    const updatedPlayers = isPlayer
      ? {
          ...existingPlayers,
          [characterId]: {
            characterId,
            type: "human",
          },
        }
      : existingPlayers;

    // Preserve ALL existing session state fields (gameTime, combat, enemies, etc.)
    await payload.update({
      collection: "sessions",
      id: session.id,
      data: {
        state: {
          ...sessionState,
          characters: updatedCharacters,
          players: updatedPlayers,
        },
      },
    });

    return NextResponse.json({
      characterId: character.characterId,
      sessionId: character.sessionId,
      name: character.name,
      archetypeId: character.archetypeId,
      isPlayer: character.isPlayer,
    });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}/characters POST] Error:`, err);
    return NextResponse.json(
      { error: "Failed to create character" },
      { status: 500 }
    );
  }
}
