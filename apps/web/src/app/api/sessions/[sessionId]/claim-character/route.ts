/**
 * POST /api/sessions/[sessionId]/claim-character
 *
 * Atomic character creation + player assignment for the multiplayer lobby.
 * Creates a character from an archetype and links it to the calling player
 * (identified from the session cookie). Re-issues the cookie with characterId.
 *
 * Input: { name: string, archetypeId: string }
 * Output: { characterId: string, name: string }
 *
 * The caller's playerId comes from the cookie — no need to pass it in the body.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, getWorldCompiled } from "@mythxengine/storage";
import type { WorldRulesConfig } from "@mythxengine/types";
import { newStressTracker } from "@/server/sessions/world-stress";
import { DB_PATH } from "@/lib/data-paths";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";
import { getSessionPlayer } from "@/lib/session-helpers";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

const ClaimCharacterSchema = z.object({
  name: z.string().min(1).max(100),
  archetypeId: z.string().min(1),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  // Authenticate — playerId comes from the cookie
  const auth = await requireSession(request, sessionId);
  if ("response" in auth) return auth.response;
  const { identity } = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = ClaimCharacterSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { name, archetypeId } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Verify this player doesn't already have a character
    const player = getSessionPlayer(session, identity.playerId);
    if (player?.characterId) {
      return NextResponse.json(
        { error: "Player already has a character", characterId: player.characterId },
        { status: 409 }
      );
    }

    // Fetch archetype data from the world pack for starting stats
    let archetypeStarting: {
      abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
      hp?: number;
      maxHp?: number;
    } = {};

    let worldRules: WorldRulesConfig | undefined;
    const worldPackId = session.worldPackId;
    if (worldPackId) {
      const db = getDb(DB_PATH);
      const compiledJson = getWorldCompiled(db, worldPackId);
      if (compiledJson) {
        try {
          const compiled = JSON.parse(compiledJson) as {
            archetypes?: Record<string, { starting?: typeof archetypeStarting }>;
            rules?: WorldRulesConfig;
          };
          archetypeStarting = compiled?.archetypes?.[archetypeId]?.starting ?? {};
          worldRules = compiled?.rules;
        } catch {
          // ignore parse errors — use defaults
        }
      }
    }

    // Build character
    const abilities = archetypeStarting.abilities ?? {};
    const hp = archetypeStarting.hp ?? 10;
    const maxHp = archetypeStarting.maxHp ?? hp;
    const characterId = crypto.randomUUID();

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
      skills: [],
      specialAbilities: [],
      equipment: { worn: {}, carried: [] },
      personality: {},
      background: "",
      stress: newStressTracker(worldRules),
    };

    // Atomic save: add character + link to player in one write
    const updatedCharacters = {
      ...(session.characters ?? {}),
      [characterId]: newCharacter,
    };
    const updatedPlayers = {
      ...(session.players ?? {}),
      [identity.playerId]: { ...player, characterId },
    };

    await sessionManager.save({
      ...session,
      characters: updatedCharacters as typeof session.characters,
      players: updatedPlayers as typeof session.players,
    });

    // Notify other lobby clients so they refresh the player list
    const eventBus = getEventBus();
    const channel = Channels.state(sessionId);
    eventBus.publish(
      channel,
      createEvent(
        "PLAYER_UPDATED",
        channel,
        {
          playerId: identity.playerId,
          characterId,
          characterName: name,
        },
        { type: "server" },
        sessionId
      )
    );

    // Re-issue cookie with characterId
    const token = await issueSessionToken({
      sessionId,
      playerId: identity.playerId,
      characterId,
      isHost: identity.isHost,
      role: identity.role,
    });

    const response = NextResponse.json({ characterId, name });
    setSessionCookie(response, token, request);
    return response;
  } catch (err) {
    console.error("[claim-character] Error:", err);
    return NextResponse.json({ error: "Failed to create character" }, { status: 500 });
  }
}
