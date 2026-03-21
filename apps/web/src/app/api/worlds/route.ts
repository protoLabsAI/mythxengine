import { NextResponse } from "next/server";
import { getDb, listWorldsMeta, getWorldCompiled } from "@rpg-mcp/storage";
import { join } from "path";

const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const DB_PATH = process.env.MYTHX_DB_PATH || join(DATA_DIR, "mythx.db");

interface WorldSummary {
  id: string;
  name: string;
  description?: string;
  tier?: string;
}

export async function GET() {
  try {
    const db = getDb(DB_PATH);

    // Fetch all completed worlds from SQLite
    const rows = listWorldsMeta(db, { status: ["draft", "published"] });

    const worlds: WorldSummary[] = [];

    for (const row of rows) {
      // Only include worlds with compiled data
      const compiled = getWorldCompiled(db, row.id);
      if (!compiled) {
        continue;
      }

      // Parse compiled to extract meta details if needed
      let meta: { name?: string; tagline?: string; settings?: { lethality?: string } } | undefined;
      try {
        const parsed = JSON.parse(compiled);
        meta = parsed.meta;
      } catch {
        // If compiled JSON is invalid, use row metadata
      }

      worlds.push({
        id: row.id,
        name: meta?.name ?? row.name ?? row.id,
        description: meta?.tagline ?? row.tagline ?? undefined,
        tier: row.tier ?? meta?.settings?.lethality,
      });
    }

    return NextResponse.json({ worlds });
  } catch (error) {
    console.error("Failed to list worlds:", error);
    return NextResponse.json({ worlds: [], error: "Failed to list worlds" }, { status: 500 });
  }
}
