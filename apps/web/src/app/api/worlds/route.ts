import { NextResponse } from "next/server";
import { z } from "zod";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import {
  listWorldsMeta,
  getWorldCompiled,
  worldExists,
  consumeQuota,
  getQuotaUsed,
} from "@mythxengine/storage";
import { slugify } from "@/lib/world-entities";
import {
  requireLicenseOrQuota,
  isQuotaPass,
  FREE_QUOTAS,
  paymentRequiredResponse,
} from "@/lib/license/server";

/**
 * Sentinel thrown inside the world-create transaction when the quota
 * race-loses (a concurrent request consumed the slot between gate-time
 * check and txn body). Caught at route boundary, translated to 402.
 *
 * Marker shape (vs. instanceof) is robust across the bun:sqlite shim
 * boundaries used in tests.
 */
class QuotaRaceLost extends Error {
  readonly isQuotaRace = true as const;
  constructor() {
    super("quota_race_lost");
  }
}
function isQuotaRaceError(err: unknown): err is QuotaRaceLost {
  return typeof err === "object" && err !== null && (err as QuotaRaceLost).isQuotaRace === true;
}

const VALID_TIERS = ["small", "medium", "large"] as const;
type Tier = (typeof VALID_TIERS)[number];

/**
 * Body schema for POST /api/worlds. Centralized so the same validation
 * fires on bad name (empty), bad tier (out-of-enum), and unknown fields.
 * `name` is trimmed and required non-empty; `tagline` defaults to ""
 * so the route handler doesn't deal with undefined; `tier` defaults to
 * "medium" matching the storage stub.
 */
const CreateWorldBodySchema = z.object({
  name: z.string().trim().min(1, "name is required and must be non-empty"),
  tagline: z.string().default(""),
  tier: z.enum(VALID_TIERS).default("medium"),
});

/**
 * Minimal compiled JSON for a brand-new world. Empty buckets for every
 * entity type the WorldBrowser knows about — without these the browser's
 * `compiled[type] ?? {}` fallbacks work, but creating the keys upfront
 * makes the on-disk shape inspectable and matches what generation
 * pipelines emit. `meta.contentCounts` starts at zero across the board.
 */
function emptyCompiled(opts: { id: string; name: string; tagline: string; tier: Tier }): string {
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
 * Body: `{ name: string, tagline?: string, tier?: "small" | "medium" | "large" }`
 *
 * The new pack ships with empty entity buckets so the world-browser UI
 * can render it immediately; users fill it in via the entity CRUD routes
 * or the generation pipeline.
 *
 * Status defaults to "draft". Use the existing /import or generation
 * routes for non-empty creation.
 */
export async function POST(request: Request) {
  // License gate — creating a world (empty or generated) is paid,
  // except every install gets one free demo slot for `generate_new_world`
  // (see FREE_QUOTAS in @/lib/license/server). The quota is consumed
  // AFTER the insert succeeds so a failed write doesn't burn the slot.
  // See docs/audits/api-license-gating.md + license-system-spec §6.
  const db = getSharedDb();
  const gate = await requireLicenseOrQuota(request, "generate_new_world", { db });
  if (gate instanceof NextResponse) return gate;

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
  const { name, tagline, tier } = parsed.data;

  try {
    // Slug derivation. If the name is unsluggable (pure emoji, etc.), we
    // bail before touching the DB — pack ids ship in URLs and storage
    // paths and need to be readable.
    const baseId = slugify(name);
    if (!baseId) {
      return NextResponse.json(
        { error: "`name` must contain at least one alphanumeric character" },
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
      // If the gate-time check told us the demo had a free slot,
      // re-verify the slot is STILL available inside this transaction
      // and consume it atomically with the INSERT. Without the in-txn
      // re-check, two concurrent demo POSTs could both clear the
      // gate-time check (await boundaries between gate read and
      // consume) and land 2 free worlds.
      if (isQuotaPass(gate)) {
        const used = getQuotaUsed(db, gate.gate);
        if (used >= FREE_QUOTAS[gate.gate]) {
          throw new QuotaRaceLost();
        }
      }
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
        emptyCompiled({ id: candidate, name, tagline, tier: tier as Tier }),
        now,
        now
      );
      // Consume INSIDE the transaction so the counter increment is
      // atomic with the world insert. A failed insert rolls back the
      // counter; a successful insert guarantees the counter advanced.
      if (isQuotaPass(gate)) {
        consumeQuota(db, gate.gate);
      }
      return candidate;
    });

    let id: string | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        id = tryCreate();
        break;
      } catch (err) {
        // Quota race — another concurrent request grabbed the demo's
        // last free slot inside our txn check. 402 with the same body
        // shape as the gate-time path so client-side error handling
        // stays uniform.
        if (isQuotaRaceError(err)) {
          return paymentRequiredResponse("generate_new_world");
        }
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
