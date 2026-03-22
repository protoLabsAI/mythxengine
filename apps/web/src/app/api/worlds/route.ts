import { NextResponse } from "next/server";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import { listWorldsMeta, getWorldCompiled } from "@rpg-mcp/storage";

interface WorldSummary {
  id: string;
  name: string;
  description?: string;
  tier?: string;
}

export async function GET() {
  try {
    const db = getSharedDb();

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
    const message = error instanceof Error ? error.message : String(error);
    console.error("[/api/worlds] Failed:", message);
    const stack =
      error instanceof Error ? error.stack?.split("\n").slice(0, 5).join("\n") : undefined;
    return NextResponse.json({ worlds: [], error: message, stack }, { status: 500 });
  }
}
