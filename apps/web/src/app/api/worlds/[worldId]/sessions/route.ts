import { NextResponse } from "next/server";
import { getDb, getWorldMeta, getWorldCompiled, listSessionsMeta } from "@rpg-mcp/storage";
import { join } from "path";

const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const DB_PATH = process.env.MYTHX_DB_PATH || join(DATA_DIR, "mythx.db");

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
  exists: boolean;
}

export async function GET(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;

  try {
    const db = getDb(DB_PATH);

    // Load world info from SQLite
    let world: WorldInfo = {
      id: worldId,
      name: worldId,
      exists: false,
    };

    try {
      const worldMeta = getWorldMeta(db, worldId);

      if (worldMeta) {
        // Check if compiled data exists (generation completed)
        const compiledJson = getWorldCompiled(db, worldId);

        if (compiledJson) {
          let meta: { name?: string; tagline?: string } | undefined;
          try {
            const parsed = JSON.parse(compiledJson);
            meta = parsed.meta;
          } catch {
            // Invalid JSON in compiled, use row metadata
          }

          world = {
            id: worldId,
            name: meta?.name ?? worldMeta.name ?? worldId,
            description: meta?.tagline ?? worldMeta.tagline ?? undefined,
            exists: true,
          };
        } else {
          // World doc exists but not fully generated
          world = {
            id: worldId,
            name: worldMeta.name ?? worldId,
            description: worldMeta.tagline ?? undefined,
            exists: false,
          };
          console.log(`[/api/worlds/${worldId}/sessions] World exists but compiled data missing`);
        }
      } else {
        console.log(`[/api/worlds/${worldId}/sessions] World not found in database`);
      }
    } catch (err) {
      console.error(`[/api/worlds/${worldId}/sessions] Error fetching world:`, err);
    }

    // Fetch sessions for this world from SQLite
    const sessions: SessionSummary[] = [];

    try {
      const sessionRows = listSessionsMeta(db, { worldPackId: worldId });

      for (const session of sessionRows) {
        sessions.push({
          id: session.id,
          name: session.name ?? `Session ${session.id.slice(0, 8)}`,
          createdAt: session.created_at ?? undefined,
          lastPlayed: session.updated_at ?? session.created_at ?? undefined,
        });
      }
    } catch (err) {
      console.error(`[/api/worlds/${worldId}/sessions] Error fetching sessions:`, err);
    }

    return NextResponse.json({ world, sessions });
  } catch (error) {
    console.error("Failed to list sessions:", error);
    return NextResponse.json(
      {
        world: { id: worldId, name: worldId, exists: false },
        sessions: [],
        error: "Failed to list sessions",
      },
      { status: 500 }
    );
  }
}
