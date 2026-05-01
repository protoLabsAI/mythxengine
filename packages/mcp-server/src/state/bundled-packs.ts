/**
 * First-run bundled-pack import.
 *
 * On MCP server startup, ensures every pack declared in
 * `bundled-packs/manifest.json` exists in the user's SQLite db. Missing
 * packs are imported from `bundled-packs/packs/<slug>.world.json`.
 *
 * Design rules:
 * - **Never overwrite an existing pack.** If the user has a pack with the
 *   same ID (whether bundled-stock or user-customized), we leave it alone.
 *   Bundled packs only fill empty slots.
 * - **Never crash the server.** All errors are logged and swallowed —
 *   the server stays bootable even if the bundle is missing or corrupt.
 * - **Path resolution works in dev + installed.** This file lives at
 *   `packages/mcp-server/src/state/bundled-packs.ts` (or `.../dist/state/...`),
 *   and bundled-packs ships at `packages/mcp-server/bundled-packs/`. From
 *   either source or dist, the relative path is the same: `../../bundled-packs`.
 *
 * Versioning: deferred. v0 imports a pack only if its ID is absent. Future
 * version-aware refresh (re-import when manifest.version bumps) lives behind
 * a flag once we have a real upgrade story.
 */

import { readFile } from "fs/promises";
import { existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { z } from "zod";
import type { WorldContentPack } from "@mythxengine/worlds";

import { worldPackManager } from "./worldpacks.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/** Two levels up from `state/bundled-packs.{ts,js}` lands at the bundle root. */
const BUNDLED_PACKS_DIR = join(__dirname, "..", "..", "bundled-packs");

const ManifestPackSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  tagline: z.string().optional(),
  tone: z.string().optional(),
  tier: z.string().optional(),
  seedFile: z.string().optional(),
  packFile: z.string(),
});

const ManifestSchema = z.object({
  version: z.string().optional(),
  generatedAt: z.string().nullable().optional(),
  packs: z.array(ManifestPackSchema),
});

type ManifestPack = z.infer<typeof ManifestPackSchema>;
type Manifest = z.infer<typeof ManifestSchema>;

export interface ImportSummary {
  imported: string[];
  skipped: string[];
  failed: Array<{ id: string; error: string }>;
}

/**
 * Import any missing bundled packs into the user's SQLite db.
 *
 * Idempotent: existing packs (by ID) are never touched.
 */
export async function importBundledPacks(): Promise<ImportSummary> {
  const summary: ImportSummary = { imported: [], skipped: [], failed: [] };

  const manifestPath = join(BUNDLED_PACKS_DIR, "manifest.json");
  if (!existsSync(manifestPath)) {
    // No bundle shipped — fine, server still boots.
    return summary;
  }

  let manifest: Manifest;
  try {
    const raw = await readFile(manifestPath, "utf-8");
    manifest = ManifestSchema.parse(JSON.parse(raw));
  } catch (err) {
    console.error(
      `[bundled-packs] failed to read or validate ${manifestPath}:`,
      err instanceof Error ? err.message : err
    );
    return summary;
  }

  // Snapshot the existing IDs once instead of N round-trips to the db.
  let existingIds: Set<string>;
  try {
    existingIds = new Set(await worldPackManager.list());
  } catch (err) {
    console.error(
      `[bundled-packs] failed to list existing packs:`,
      err instanceof Error ? err.message : err
    );
    return summary;
  }

  for (const pack of manifest.packs) {
    if (existingIds.has(pack.id)) {
      summary.skipped.push(pack.id);
      continue;
    }

    try {
      await importOnePack(pack);
      summary.imported.push(pack.id);
      // Defensive: guard against duplicate IDs in manifest.packs.
      existingIds.add(pack.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      summary.failed.push({ id: pack.id, error: message });
      console.error(`[bundled-packs] failed to import ${pack.id}: ${message}`);
    }
  }

  if (summary.imported.length > 0) {
    console.info(
      `[bundled-packs] imported ${summary.imported.length} pack(s): ${summary.imported.join(", ")}`
    );
  }

  return summary;
}

async function importOnePack(pack: ManifestPack): Promise<void> {
  const packPath = join(BUNDLED_PACKS_DIR, pack.packFile);
  if (!existsSync(packPath)) {
    throw new Error(`pack file missing at ${packPath}`);
  }

  const raw = await readFile(packPath, "utf-8");
  const parsed = JSON.parse(raw) as unknown;

  // The on-disk form is the WorldContentPack JSON the workflow emits.
  // Sanity-check meta.id matches what the manifest claims so we don't
  // import a pack under the wrong key, then narrow to WorldContentPack.
  const metaId =
    parsed && typeof parsed === "object" && "meta" in parsed
      ? (parsed.meta as { id?: unknown })?.id
      : undefined;
  if (typeof metaId !== "string") {
    throw new Error(`pack JSON has no meta.id`);
  }
  if (metaId !== pack.id) {
    throw new Error(`pack meta.id ${metaId} does not match manifest id ${pack.id}`);
  }

  await worldPackManager.save(pack.id, parsed as WorldContentPack);
}
