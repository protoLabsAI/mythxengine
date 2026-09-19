/**
 * POST /api/sessions/[sessionId]/add-ai-player
 *
 * Host-only. Creates an AI-controlled PC from an archetype and adds it
 * to the session. Atomic: creates player + character + links them in
 * one write, then emits PLAYER_UPDATED so all lobby clients refresh.
 *
 * Input: { archetypeId: string, name?: string, playstyle?: string }
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, getWorldCompiled } from "@mythxengine/storage";
import type { WorldRulesConfig } from "@mythxengine/types";
import { newStressTracker } from "@/server/sessions/world-stress";
import { DB_PATH } from "@/lib/data-paths";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { requireHost } from "@/lib/session-auth";
import { getEventBus, Channels, createEvent } from "@/server/eventBus";

const AddAIPlayerSchema = z.object({
  archetypeId: z.string().min(1),
  name: z.string().max(100).optional(),
  playstyle: z.enum(["tactical", "roleplay", "cautious", "reckless"]).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireHost(request, sessionId);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = AddAIPlayerSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parseResult.error.format() },
      { status: 400 }
    );
  }

  const { archetypeId, name, playstyle = "roleplay" } = parseResult.data;

  try {
    const sessionManager = getSessionManager();
    const session = await sessionManager.get(sessionId);
    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Fetch archetype data from world pack
    let archetypeName = "Companion";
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
            archetypes?: Record<string, { name?: string; starting?: typeof archetypeStarting }>;
            rules?: WorldRulesConfig;
          };
          worldRules = compiled?.rules;
          const arch = compiled?.archetypes?.[archetypeId];
          if (arch) {
            archetypeName = arch.name ?? archetypeId;
            archetypeStarting = arch.starting ?? {};
          }
        } catch {
          // ignore parse errors — use defaults
        }
      }
    }

    const characterName = name || archetypeName;
    const playerId = crypto.randomUUID();
    const characterId = crypto.randomUUID();

    // Build character from archetype
    const abilities = archetypeStarting.abilities ?? {};
    const hp = archetypeStarting.hp ?? 10;
    const maxHp = archetypeStarting.maxHp ?? hp;

    const newCharacter = {
      id: characterId,
      name: characterName,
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
      isPlayer: true,
    };

    // Build AI player
    const newPlayer = {
      id: playerId,
      name: characterName,
      role: "pc" as const,
      controlType: "ai" as const,
      characterId,
      status: "active" as const,
      aiPersona: {
        playstyle,
        talkativeness: 5,
        personalityNotes: "",
      },
      joinedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };

    // Atomic save: add character + player in one write
    await sessionManager.save({
      ...session,
      characters: {
        ...(session.characters ?? {}),
        [characterId]: newCharacter,
      } as typeof session.characters,
      players: {
        ...(session.players ?? {}),
        [playerId]: newPlayer,
      } as typeof session.players,
    });

    // Notify lobby clients
    const eventBus = getEventBus();
    const channel = Channels.state(sessionId);
    eventBus.publish(
      channel,
      createEvent(
        "PLAYER_UPDATED",
        channel,
        { playerId, characterId, characterName, controlType: "ai" },
        { type: "server" },
        sessionId
      )
    );

    return NextResponse.json({
      playerId,
      characterId,
      characterName,
      archetypeId,
      playstyle,
    });
  } catch (err) {
    console.error("[add-ai-player] Error:", err);
    return NextResponse.json({ error: "Failed to add AI player" }, { status: 500 });
  }
}
