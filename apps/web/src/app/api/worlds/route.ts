import { NextResponse } from "next/server";
import { z } from "zod";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import { listWorldsMeta, getWorldCompiled, worldExists } from "@mythxengine/storage";
import { slugify } from "@/lib/world-entities";
import { requireLicense } from "@/lib/license/server";

/**
 * Provenance tier stored on every world created through this route. The
 * library reads `world_packs.tier` as provenance (starter / community /
 * premium / custom — see `WorldCard`), so a world the user creates here
 * is always "custom". The caller cannot choose it.
 */
const CREATED_WORLD_TIER = "custom";

/** Length caps for the user-entered name and tagline. */
const MAX_NAME_LENGTH = 80;
const MAX_TAGLINE_LENGTH = 200;

/**
 * Body schema for POST /api/worlds. Centralized so the same validation
 * fires on bad name (empty or too long), a too-long tagline, and unknown
 * fields (the schema is strict). `name` is trimmed and required
 * non-empty; `tagline` defaults to "" so the route handler doesn't deal
 * with undefined.
 */
const CreateWorldBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "name is required and must be non-empty")
      .max(MAX_NAME_LENGTH, `name must be at most ${MAX_NAME_LENGTH} characters`),
    tagline: z
      .string()
      .max(MAX_TAGLINE_LENGTH, `tagline must be at most ${MAX_TAGLINE_LENGTH} characters`)
      .default(""),
  })
  .strict();

/**
 * Minimal compiled JSON for a brand-new world. Empty buckets for every
 * entity type the WorldBrowser knows about — without these the browser's
 * `compiled[type] ?? {}` fallbacks work, but creating the keys upfront
 * makes the on-disk shape inspectable and matches what generation
 * pipelines emit. `meta.contentCounts` starts at zero across the board.
 */
function emptyCompiled(opts: { id: string; name: string; tagline: string }): string {
  return JSON.stringify({
    meta: {
      id: opts.id,
      name: opts.name,
      tagline: opts.tagline,
      version: "0.1.0",
      aesthetic: { visualStyle: "", tone: "", themes: [], inspirations: [] },
      settings: {
        lethality: "medium",
        magicLevel: "rare",
        technologyLevel: "medieval",
        supernaturalPresence: "subtle",
      },
      contentCounts: {
        archetypes: 0,
        items: 0,
        monsters: 0,
        encounters: 0,
        conditions: 0,
        locations: 0,
        npcs: 0,
        factions: 0,
      },
    },
    archetypes: {},
    items: {},
    monsters: {},
    encounters: {},
    conditions: {},
    locations: {},
    npcs: {},
    factions: {},
    situations: {},
    arcs: {},
    narrativeGuidance: {
      openingScenes: [],
      plotHooks: [],
      commonConflicts: [],
      resolutionPatterns: [],
    },
  });
}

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

/**
 * POST /api/worlds
 *
 * Create a new (empty) world pack from a minimal seed. The id is server-
 * derived from the slugified name (`-2`, `-3` collision suffixes), never
 * accepted from the caller — keeps pack ids consistent with how the
 * generation pipeline names them and prevents id-spoofing.
 *
 * Body: `{ name: string (≤80), tagline?: string (≤200) }`. The pack is
 * stored with tier "custom" (provenance — the user made it).
 *
 * The new pack ships with empty entity buckets so the world-browser UI
 * can render it immediately; users fill it in via the entity CRUD routes
 * or the generation pipeline.
 *
 * Status defaults to "draft". Use the existing /import or generation
 * routes for non-empty creation.
 */
export async function POST(request: Request) {
  // License gate — creating a blank world is a paid feature on its own
  // dedicated gate. Demo's free `generate_new_world` slot is reserved
  // for the actual generation flow at /api/generate/start, not for
  // empty-pack scaffolding from this route. See license-system-spec §6.
  const gate = await requireLicense(request, "create_blank_world");
  if (gate instanceof NextResponse) return gate;
  const db = getSharedDb();

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
  }

  const parsed = CreateWorldBodySchema.safeParse(raw);
  if (!parsed.success) {
    // Surface the first issue's message — Zod's full issue list is
    // available under `issues` for callers who want field-level detail.
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid request body",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }
  const { name, tagline } = parsed.data;
  const tier = CREATED_WORLD_TIER;

  try {
    // Slug derivation. If the name is unsluggable (pure emoji, etc.), we
    // bail before touching the DB — pack ids ship in URLs and storage
    // paths and need to be readable.
    const baseId = slugify(name);
    if (!baseId) {
      const message = "`name` must contain at least one alphanumeric character";
      return NextResponse.json(
        { error: message, issues: [{ path: "name", message }] },
        { status: 400 }
      );
    }

    // Resolve id + persist atomically. The id-pick loop and both write
    // statements run inside one transaction, with retry on UNIQUE
    // constraint violations — covers the (rare in single-process Next,
    // but possible) race where two concurrent POSTs both pick the same
    // suffix between exists-check and insert.
    const insertStub = db.prepare(
      `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const tryCreate = db.transaction(() => {
      let candidate = baseId;
      let n = 2;
      while (worldExists(db, candidate)) {
        candidate = `${baseId}-${n}`;
        n += 1;
      }
      const now = new Date().toISOString();
      insertStub.run(
        candidate,
        name,
        tagline,
        tier,
        "draft",
        emptyCompiled({ id: candidate, name, tagline }),
        now,
        now
      );
      return candidate;
    });

    let id: string | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        id = tryCreate();
        break;
      } catch (err) {
        // SQLITE_CONSTRAINT_UNIQUE → another writer grabbed our slug;
        // re-roll. Anything else is a real failure.
        const message = err instanceof Error ? err.message : String(err);
        if (!message.includes("UNIQUE")) throw err;
      }
    }
    if (!id) {
      throw new Error("could not allocate a unique world id after 5 attempts");
    }

    return NextResponse.json({ id, name, tagline, tier, status: "draft" }, { status: 201 });
  } catch (err) {
    console.error("[/api/worlds] POST failed:", err);
    return NextResponse.json({ error: "Failed to create world" }, { status: 500 });
  }
}
