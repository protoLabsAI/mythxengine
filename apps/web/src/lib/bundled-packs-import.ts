/**
 * First-run bundled-pack import for the web server.
 *
 * On Next.js server startup, ensures every pack declared in
 * `<BUNDLED_PACKS_DIR>/manifest.json` exists in the user's SQLite db.
 *
 * Mirrors `@mythxengine/mcp-server`'s import logic but operates on the
 * web app's `SqliteWorldPackManager`. We can't reuse the MCP server's
 * implementation directly because it imports the MCP server's global
 * `worldPackManager` state.
 *
 * Design rules (same as the MCP server's version):
 * - Never overwrite an existing pack — bundled imports only fill empty slots.
 * - Never crash the server — all errors are logged and swallowed.
 * - Path resolution is via `BUNDLED_PACKS_DIR` env var. The desktop
 *   sidecar sets this to `<extracted-server-root>/bundled-packs/`. In
 *   dev, leave it unset and import is skipped.
 */

import { readFile } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";
import { WorldContentPackSchema } from "@mythxengine/worlds";

import { readBundledManifest } from "./bundled-manifest";
import { startBundledSceneBake } from "./bundled-scene-bake";
import { getWorldPackManager } from "./sqlite-tool-context";

/**
 * Import missing bundled packs, then start (without awaiting) the background
 * bake of missing location scene art for the installed bundled worlds.
 */
export async function importBundledPacks(): Promise<void> {
  const manifest = await readBundledManifest();
  if (!manifest) return;
  const { dir, packs } = manifest;

  const manager = getWorldPackManager();
  let existingIds: Set<string>;
  try {
    existingIds = new Set(await manager.list());
  } catch (err) {
    console.error(
      `[bundled-packs] failed to list existing packs:`,
      err instanceof Error ? err.message : err
    );
    return;
  }

  const imported: string[] = [];
  for (const pack of packs) {
    if (existingIds.has(pack.id)) continue;
    try {
      const packPath = join(dir, pack.packFile);
      if (!existsSync(packPath)) {
        console.warn(`[bundled-packs] missing ${pack.id}: ${packPath}`);
        continue;
      }
      const raw = await readFile(packPath, "utf-8");
      const parsed = JSON.parse(raw) as unknown;
      // Bundled packs store images at entity.imageUrl (legacy bake-pack
      // output). Normalize to the schema's images.portrait shape so the
      // images survive validation and the world browser can read them
      // via entity.images.portrait.url.
      normalizeBundledImages(parsed);
      const validated = WorldContentPackSchema.parse(parsed);
      if (validated.meta.id !== pack.id) {
        console.warn(`[bundled-packs] meta.id mismatch for ${pack.id}: got ${validated.meta.id}`);
        continue;
      }
      await manager.save(pack.id, validated);
      imported.push(pack.id);
      existingIds.add(pack.id);
    } catch (err) {
      console.error(
        `[bundled-packs] failed to import ${pack.id}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  if (imported.length > 0) {
    console.info(`[bundled-packs] imported ${imported.length} pack(s): ${imported.join(", ")}`);
  }

  // Bundled worlds ship without art; make their location scenes here, in the
  // background. Startup never waits on it and it never throws.
  try {
    void startBundledSceneBake();
  } catch (err) {
    console.error(
      "[bundled-packs] could not start the scene-art bake:",
      err instanceof Error ? err.message : err
    );
  }
}

/**
 * Convert legacy `entity.imageUrl: "data:image/..."` (bake-pack output)
 * into the schema's `entity.images.portrait.url` shape. Mutates in place
 * so the existing parse path picks up the normalized data.
 */
function normalizeBundledImages(pack: unknown): void {
  if (!pack || typeof pack !== "object") return;
  const buckets = [
    "archetypes",
    "items",
    "monsters",
    "encounters",
    "conditions",
    "locations",
    "npcs",
    "factions",
    "situations",
    "arcs",
  ] as const;
  const root = pack as Record<string, unknown>;
  for (const bucket of buckets) {
    const entities = root[bucket];
    if (!entities || typeof entities !== "object") continue;
    for (const entity of Object.values(entities as Record<string, unknown>)) {
      if (!entity || typeof entity !== "object") continue;
      const e = entity as Record<string, unknown>;
      const legacy = e.imageUrl;
      if (typeof legacy !== "string" || legacy.length === 0) continue;
      const existing = (e.images ?? {}) as Record<string, unknown>;
      // Don't overwrite a pre-existing portrait — `images.portrait`
      // wins if both are present.
      if (!existing.portrait) {
        existing.portrait = {
          url: legacy,
          alt: typeof e.name === "string" ? e.name : "",
        };
        e.images = existing;
      }
      delete e.imageUrl;
    }
  }
}
