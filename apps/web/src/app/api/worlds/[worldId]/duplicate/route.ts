import { NextResponse } from "next/server";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import {
  getWorldCompiled,
  getWorldMeta,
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

class QuotaRaceLost extends Error {
  readonly isQuotaRace = true as const;
  constructor() {
    super("quota_race_lost");
  }
}
function isQuotaRaceError(err: unknown): err is QuotaRaceLost {
  return typeof err === "object" && err !== null && (err as QuotaRaceLost).isQuotaRace === true;
}

type RouteParams = { params: Promise<{ worldId: string }> };

/**
 * POST /api/worlds/[worldId]/duplicate
 *
 * Forks a world pack — copies the compiled JSON under a new id with a
 * new name. Useful for "save as", branching during development, or
 * making variants without losing the original.
 *
 * Body (all optional): `{ name?: string, tagline?: string }`
 *   - `name`: new pack name. Defaults to `"<original name> (copy)"`.
 *     The id is derived from the slugified name with `-2`, `-3`
 *     collision suffixes — ids are server-controlled, never accepted
 *     from the caller (matches the POST /api/worlds policy).
 *   - `tagline`: optional override. Defaults to the original's tagline.
 *
 * Sessions, media files, and the original pack are unaffected. The
 * compiled JSON's `meta.id` and `meta.name` are rewritten to match the
 * new pack so downstream consumers see a self-consistent record.
 */
export async function POST(request: Request, { params }: RouteParams) {
  // License gate — duplicating a world pack creates a new one, same
  // gate as `/api/worlds POST`. Demo gets one free `generate_new_world`
  // slot per install (FREE_QUOTAS); duplicates count against it just
  // like a fresh generation.
  const db = getSharedDb();
  const gate = await requireLicenseOrQuota(request, "generate_new_world", { db });
  if (gate instanceof NextResponse) return gate;

  const { worldId } = await params;

  // Body is optional — empty body uses defaults. Read the raw text first
  // because content-length isn't reliably set on POSTs without a body
  // (Node's Request constructor doesn't auto-populate it), so the only
  // reliable "is there a body" signal is the body itself.
  let body: { name?: unknown; tagline?: unknown } = {};
  const raw = await request.text();
  if (raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed !== null) {
        if (typeof parsed !== "object" || Array.isArray(parsed)) {
          return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
        }
        body = parsed as typeof body;
      }
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
  }

  try {
    if (!worldExists(db, worldId)) {
      return NextResponse.json({ error: `World '${worldId}' not found` }, { status: 404 });
    }

    const sourceMeta = getWorldMeta(db, worldId);
    const sourceCompiledJson = getWorldCompiled(db, worldId);
    if (!sourceMeta || !sourceCompiledJson) {
      // Pack row exists but has no compiled blob — nothing to duplicate.
      return NextResponse.json(
        { error: `World '${worldId}' has no compiled data to duplicate` },
        { status: 409 }
      );
    }

    let sourceCompiled: Record<string, unknown>;
    try {
      sourceCompiled = JSON.parse(sourceCompiledJson);
    } catch {
      return NextResponse.json(
        { error: `World '${worldId}' has invalid compiled data` },
        { status: 500 }
      );
    }

    // Sanity-check the source's `meta` block. We don't require a fully-
    // valid WorldMetaSchema (the generation pipeline produces
    // intermediate states with missing fields), but we DO require meta
    // to be an object — otherwise the meta-rewrite below would corrupt
    // the duplicate. Surface as 409 so the caller knows the source pack
    // is unfit to fork without forcing a 500.
    if (
      sourceCompiled.meta !== undefined &&
      (typeof sourceCompiled.meta !== "object" ||
        sourceCompiled.meta === null ||
        Array.isArray(sourceCompiled.meta))
    ) {
      return NextResponse.json(
        { error: `World '${worldId}' has malformed meta — cannot duplicate` },
        { status: 409 }
      );
    }

    const newName =
      typeof body.name === "string" && body.name.trim().length > 0
        ? body.name.trim()
        : `${sourceMeta.name} (copy)`;
    const newTagline = typeof body.tagline === "string" ? body.tagline : (sourceMeta.tagline ?? "");

    const baseId = slugify(newName);
    if (!baseId) {
      return NextResponse.json(
        { error: "`name` must contain at least one alphanumeric character" },
        { status: 400 }
      );
    }

    // Atomic id-pick + insert. Same retry-on-UNIQUE shape as POST
    // /api/worlds — covers concurrent duplicate calls racing on the
    // same `<source> (copy)` slug.
    const insertStub = db.prepare(
      `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const tryDuplicate = db.transaction(() => {
      // Re-verify quota inside the transaction so check + consume +
      // INSERT are atomic. See /api/worlds POST for the same pattern.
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

      // Build a shallow clone with a rewritten meta so the new pack's
      // compiled blob is self-consistent without mutating the source's
      // in-memory parsed object. The retry loop runs `tryDuplicate`
      // multiple times on UNIQUE conflicts; mutating sourceCompiled
      // in-place would smear meta updates from earlier attempts onto
      // later ones (and into the source pack's manager cache).
      const clonedCompiled: Record<string, unknown> = { ...sourceCompiled };
      if (
        sourceCompiled.meta &&
        typeof sourceCompiled.meta === "object" &&
        !Array.isArray(sourceCompiled.meta)
      ) {
        clonedCompiled.meta = {
          ...(sourceCompiled.meta as Record<string, unknown>),
          id: candidate,
          name: newName,
          tagline: newTagline,
        };
      }

      const now = new Date().toISOString();
      insertStub.run(
        candidate,
        newName,
        newTagline,
        sourceMeta.tier,
        "draft",
        JSON.stringify(clonedCompiled),
        now,
        now
      );
      // Consume inside the txn so a rolled-back insert (UNIQUE retry,
      // unexpected error) also rolls back the counter increment.
      if (isQuotaPass(gate)) {
        consumeQuota(db, gate.gate);
      }
      return candidate;
    });

    let newId: string | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        newId = tryDuplicate();
        break;
      } catch (err) {
        // In-txn quota race → translate to 402 with the same body
        // shape as a gate-time rejection.
        if (isQuotaRaceError(err)) {
          return paymentRequiredResponse("generate_new_world");
        }
        const message = err instanceof Error ? err.message : String(err);
        if (!message.includes("UNIQUE")) throw err;
      }
    }
    if (!newId) {
      throw new Error("could not allocate a unique world id after 5 attempts");
    }

    return NextResponse.json(
      { id: newId, name: newName, tagline: newTagline, sourceId: worldId, status: "draft" },
      { status: 201 }
    );
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/duplicate] POST failed:`, err);
    return NextResponse.json({ error: "Failed to duplicate world" }, { status: 500 });
  }
}
