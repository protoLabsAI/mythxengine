import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";

// Types for session data parsing
interface SessionCharacter {
  id: string;
  name: string;
  hp?: { current?: number; max?: number } | number;
  maxHp?: number;
  conditions?: Array<{ name: string } | string>;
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
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  try {
    const payload = await getPayload({ config });

    // Fetch session from Payload
    const result = await payload.find({
      collection: "sessions",
      where: { sessionId: { equals: sessionId } },
      limit: 1,
    });

    if (result.docs.length === 0) {
      // Session doesn't exist yet - return empty state
      return NextResponse.json({
        session: null,
        gameSnapshot: null,
      });
    }

    const doc = result.docs[0];
    const state = (doc.state ?? {}) as SessionState;

    // Build a game snapshot from the session data
    const characters = Object.values(state.characters ?? {}).map((char) => {
      const hpValue = typeof char.hp === 'object' ? char.hp : { current: char.hp, max: char.maxHp };
      return {
        id: char.id,
        name: char.name,
        hp: hpValue?.current ?? 0,
        maxHp: hpValue?.max ?? char.maxHp ?? 10,
        conditions: (char.conditions ?? []).map((c) => typeof c === 'string' ? c : c.name),
        isPlayer: Object.values(state.players ?? {}).some(
          (p) => p.characterId === char.id
        ),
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
            const hp = typeof hpValue === 'object' ? hpValue?.current ?? 0 : hpValue ?? 0;
            const maxHp = typeof hpValue === 'object' ? hpValue?.max ?? 10 : char?.maxHp ?? 10;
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

    const gameTime = doc.gameTime ?? state.gameTime;
    const gameSnapshot = {
      sessionId: doc.sessionId,
      worldPackId: doc.worldPackId ?? state.worldPackId ?? null,
      characters,
      combat,
      time: {
        day: gameTime?.day ?? 1,
        hour: gameTime?.hour ?? 8,
        minute: gameTime?.minute ?? 0,
        formatted: `Day ${gameTime?.day ?? 1}, ${String(gameTime?.hour ?? 8).padStart(2, "0")}:${String(gameTime?.minute ?? 0).padStart(2, "0")}`,
      },
      lastUpdated: doc.updatedAt ?? new Date().toISOString(),
    };

    return NextResponse.json({
      session: {
        id: doc.sessionId,
        name: doc.name ?? `Session ${doc.sessionId?.slice(0, 8) ?? "unknown"}`,
        worldPackId: doc.worldPackId ?? state.worldPackId,
      },
      gameSnapshot,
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
