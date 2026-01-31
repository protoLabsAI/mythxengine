import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

const DATA_DIR = process.env.RPG_MCP_DATA_DIR ?? "/Users/kj/dev/rpg-mcp/data";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  try {
    const sessionPath = path.join(DATA_DIR, `${sessionId}.session.json`);
    const content = await fs.readFile(sessionPath, "utf-8");
    const session = JSON.parse(content);

    // Build a game snapshot from the session data
    const characters = Object.values(session.characters ?? {}).map((char: any) => ({
      id: char.id,
      name: char.name,
      hp: char.hp?.current ?? char.hp ?? 0,
      maxHp: char.hp?.max ?? char.maxHp ?? 10,
      conditions: (char.conditions ?? []).map((c: any) => c.name ?? c),
      isPlayer: Object.values(session.players ?? {}).some(
        (p: any) => p.characterId === char.id
      ),
    }));

    const combat = session.combat?.active
      ? {
          active: true,
          round: session.combat.round ?? 1,
          currentTurnId: session.combat.currentTurnId ?? null,
          combatants: (session.combat.turnOrder ?? []).map((id: string, index: number) => {
            const char = session.characters?.[id] ?? session.enemies?.[id];
            const isEnemy = id in (session.enemies ?? {});
            return {
              id,
              name: char?.name ?? id,
              hp: char?.hp?.current ?? 0,
              maxHp: char?.hp?.max ?? 10,
              initiative: (session.combat.turnOrder?.length ?? 0) - index,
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
  } catch (error) {
    // Session doesn't exist yet - return empty state
    return NextResponse.json({
      session: null,
      gameSnapshot: null,
    });
  }
}
