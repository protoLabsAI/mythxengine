import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

// Data directory - same as agent uses
const DATA_DIR = process.env.RPG_MCP_DATA_DIR ?? "/Users/kj/dev/rpg-mcp/data";
const WORLDS_DIR = path.join(DATA_DIR, "worlds");

interface WorldSummary {
  id: string;
  name: string;
  description?: string;
  tier?: string;
}

export async function GET() {
  try {
    // Read world pack files from disk
    const files = await fs.readdir(WORLDS_DIR).catch(() => []);

    const worlds: WorldSummary[] = [];

    for (const file of files) {
      if (!file.endsWith(".world.json")) continue;

      try {
        const content = await fs.readFile(path.join(WORLDS_DIR, file), "utf-8");
        const pack = JSON.parse(content);

        // World packs have meta.name, meta.id structure
        const meta = pack.meta ?? pack;
        const fileId = file.replace(".world.json", "");

        worlds.push({
          id: meta.id ?? fileId,
          name: meta.name ?? meta.id ?? fileId,
          description: meta.tagline ?? meta.description,
          tier: meta.tier ?? meta.settings?.lethality,
        });
      } catch (e) {
        console.error(`Failed to read world pack ${file}:`, e);
      }
    }

    return NextResponse.json({ worlds });
  } catch (error) {
    console.error("Failed to list worlds:", error);
    return NextResponse.json({ worlds: [], error: "Failed to list worlds" }, { status: 500 });
  }
}
