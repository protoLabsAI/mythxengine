import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

const DATA_DIR = process.env.RPG_MCP_DATA_DIR ?? "/Users/kj/dev/rpg-mcp/data";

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

interface SessionData {
  metadata?: { id?: string; name?: string; worldPackId?: string };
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
    const sessionPath = path.join(DATA_DIR, `${sessionId}.session.json`);
    const content = await fs.readFile(sessionPath, "utf-8");
    const session = JSON.parse(content) as SessionData;

    // Build a game snapshot from the session data
    const characters = Object.values(session.characters ?? {}).map((char) => {
      const hpValue = typeof char.hp === 'object' ? char.hp : { current: char.hp, max: char.maxHp };
      return {
        id: char.id,
        name: char.name,
        hp: hpValue?.current ?? 0,
        maxHp: hpValue?.max ?? char.maxHp ?? 10,
        conditions: (char.conditions ?? []).map((c) => typeof c === 'string' ? c : c.name),
        isPlayer: Object.values(session.players ?? {}).some(
          (p) => p.characterId === char.id
        ),
      };
    });

    const sessionCombat = session.combat;
    const combat = sessionCombat?.active
      ? {
          active: true,
          round: sessionCombat.round ?? 1,
          currentTurnId: sessionCombat.currentTurnId ?? null,
          combatants: (sessionCombat.turnOrder ?? []).map((id: string, index: number) => {
            const char = session.characters?.[id] ?? session.enemies?.[id];
            const isEnemy = id in (session.enemies ?? {});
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

    const gameSnapshot = {
      sessionId: session.metadata?.id ?? sessionId,
      worldPackId: session.worldPackId ?? session.metadata?.worldPackId ?? null,
      characters,
      combat,
      time: {
        day: session.gameTime?.day ?? 1,
        hour: session.gameTime?.hour ?? 8,
        minute: session.gameTime?.minute ?? 0,
        formatted: `Day ${session.gameTime?.day ?? 1}, ${String(session.gameTime?.hour ?? 8).padStart(2, "0")}:${String(session.gameTime?.minute ?? 0).padStart(2, "0")}`,
      },
      lastUpdated: new Date().toISOString(),
    };

    return NextResponse.json({
      session: {
        id: sessionId,
        name: session.metadata?.name ?? `Session ${sessionId.slice(0, 8)}`,
        worldPackId: session.worldPackId ?? session.metadata?.worldPackId,
      },
      gameSnapshot,
    });
  } catch {
    // Session doesn't exist yet - return empty state
    return NextResponse.json({
      session: null,
      gameSnapshot: null,
    });
  }
}
