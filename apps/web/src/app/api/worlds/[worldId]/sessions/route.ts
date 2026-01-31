import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

// Data directory - same as agent uses
const DATA_DIR = process.env.RPG_MCP_DATA_DIR ?? "/Users/kj/dev/rpg-mcp/data";
const WORLDS_DIR = path.join(DATA_DIR, "worlds");

interface SessionSummary {
  id: string;
  name: string;
  createdAt?: string;
  lastPlayed?: string;
}

interface WorldInfo {
  id: string;
  name: string;
  description?: string;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ worldId: string }> }
) {
  const { worldId } = await params;

  try {
    // Load world info
    let world: WorldInfo & { exists: boolean } = {
      id: worldId,
      name: worldId,
      exists: false,
    };

    try {
      const worldPath = path.join(WORLDS_DIR, `${worldId}.world.json`);
      const content = await fs.readFile(worldPath, "utf-8");
      const pack = JSON.parse(content);
      // World packs have meta.name, meta.id structure
      const meta = pack.meta ?? pack;
      world = {
        id: meta.id ?? worldId,
        name: meta.name ?? worldId,
        description: meta.tagline ?? meta.description,
        exists: true,
      };
    } catch {
      // World file doesn't exist
      console.log(`[/api/worlds/${worldId}/sessions] World pack not found`);
    }

    // Read session files that belong to this world
    const files = await fs.readdir(DATA_DIR).catch(() => []);
    const sessions: SessionSummary[] = [];

    for (const file of files) {
      if (!file.endsWith(".session.json")) continue;

      try {
        const content = await fs.readFile(path.join(DATA_DIR, file), "utf-8");
        const session = JSON.parse(content);

        // Get worldPackId from either root or metadata
        const sessionWorldId = session.worldPackId ?? session.metadata?.worldPackId;

        // Only include sessions for this world
        if (sessionWorldId !== worldId) {
          continue;
        }

        // Session ID is the filename (UUID)
        const sessionId = file.replace(".session.json", "");

        // Get name from metadata, fallback to truncated ID
        const name = session.metadata?.name ?? `Session ${sessionId.slice(0, 8)}`;

        sessions.push({
          id: sessionId,
          name,
          createdAt: session.metadata?.createdAt,
          lastPlayed: session.metadata?.lastPlayed ?? session.metadata?.createdAt,
        });
      } catch (e) {
        console.error(`Failed to read session ${file}:`, e);
      }
    }

    // Sort by last played, most recent first
    sessions.sort((a, b) => {
      const aTime = a.lastPlayed ? new Date(a.lastPlayed).getTime() : 0;
      const bTime = b.lastPlayed ? new Date(b.lastPlayed).getTime() : 0;
      return bTime - aTime;
    });

    return NextResponse.json({ world, sessions });
  } catch (error) {
    console.error("Failed to list sessions:", error);
    return NextResponse.json(
      { world: { id: worldId, name: worldId }, sessions: [], error: "Failed to list sessions" },
      { status: 500 }
    );
  }
}
