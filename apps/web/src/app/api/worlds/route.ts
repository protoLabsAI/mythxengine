import { NextResponse } from "next/server";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import { listWorldsMeta, getWorldCompiled } from "@mythxengine/storage";

interface WorldSummary {
  id: string;
  name: string;
  description?: string;
  tier?: string;
  genre?: string;
  sessionsCount?: number;
  author?: string;
}

export async function GET() {
  try {
    const db = getSharedDb();

    // Fetch all worlds from SQLite
    const rows = listWorldsMeta(db, { status: ["draft", "published"] });

    // Count sessions per world pack
    const sessionCounts: Record<string, number> = {};
    try {
      const sessionRows = db
        .prepare(
          "SELECT world_pack_id, COUNT(*) as count FROM sessions WHERE world_pack_id IS NOT NULL GROUP BY world_pack_id"
        )
        .all() as Array<{ world_pack_id: string; count: number }>;
      for (const row of sessionRows) {
        sessionCounts[row.world_pack_id] = row.count;
      }
    } catch {
      // Sessions table may not have world_pack_id column in older schemas
    }

    const worlds: WorldSummary[] = [];

    for (const row of rows) {
      // Only include worlds with compiled data
      const compiled = getWorldCompiled(db, row.id);
      if (!compiled) {
        continue;
      }

      // Parse compiled to extract meta details
      let meta:
        | {
            name?: string;
            tagline?: string;
            aesthetic?: { tone?: string; themes?: string[] };
            settings?: { lethality?: string; technologyLevel?: string };
            contentCounts?: { archetypes?: number; locations?: number; monsters?: number };
          }
        | undefined;
      try {
        const parsed = JSON.parse(compiled);
        meta = parsed.meta;
      } catch {
        // If compiled JSON is invalid, use row metadata
      }

      // Derive genre from aesthetic tone/themes or technology level
      const tone = meta?.aesthetic?.tone?.toLowerCase() ?? "";
      const techLevel = meta?.settings?.technologyLevel ?? "";
      let genre = "fantasy"; // default
      if (techLevel === "futuristic" || techLevel === "modern") genre = "scifi";
      else if (tone.includes("horror") || tone.includes("dread")) genre = "horror";
      else if (tone.includes("mystery") || tone.includes("noir")) genre = "mystery";
      else if (tone.includes("comedy") || tone.includes("humor") || tone.includes("absurd"))
        genre = "comedy";

      worlds.push({
        id: row.id,
        name: meta?.name ?? row.name ?? row.id,
        description: meta?.tagline ?? row.tagline ?? undefined,
        tier: row.tier ?? "medium",
        genre,
        sessionsCount: sessionCounts[row.id] ?? 0,
        author: "You",
      });
    }

    return NextResponse.json({ worlds });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[/api/worlds] Failed:", message);
    return NextResponse.json({ worlds: [], error: "Failed to list worlds" }, { status: 500 });
  }
}
