#!/usr/bin/env npx tsx
/**
 * Backfill missing location scene art for installed worlds.
 *
 * Scene images belong to the world: a location without accepted scene art
 * makes every frame there fall back to on-demand generation (or no art at
 * all). This runs the same bulk image tool the world-gen route bakes with
 * (generate_world_images, entityTypes ["location"]) over every world pack in
 * the data dir's mythx.db, against the same SQLite + world-media storage.
 * Locations that already have art are reported as cached and left alone.
 *
 * Requires explicit Image Gen settings, PIXELGEN_URL, or IMAGE_API_URL
 * (not needed for --dry-run).
 *
 * Usage:
 *   pnpm worlds:backfill-scenes
 *   pnpm worlds:backfill-scenes --world <pack-id>
 *   pnpm worlds:backfill-scenes --dry-run
 *
 * Exits non-zero when any location is still missing scene art afterwards.
 */

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ImageGenConfig, ToolContext } from "@mythxengine/types";
import {
  createWorldRulesResolver,
  generateWorldImagesTool,
  GenerateWorldImagesInputSchema,
  nullEventBus,
  type GenerateWorldImagesOutput,
} from "@mythxengine/tools";
import {
  getDb,
  SqliteSessionManager,
  SqliteWorldPackManager,
  WorldMediaManager,
} from "@mythxengine/storage";
// Not a root dependency — import the resolver the bulk tool uses from source.
import { resolveWorldImage } from "../packages/worlds/src/image-resolver.js";
import {
  loadOfflineEnvironment,
  offlineDataDir,
  offlineImageGenConfig,
} from "./lib/offline-imagegen.js";

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = join(dirname(__filename), "..");

const USAGE = "Usage: pnpm worlds:backfill-scenes [--world <pack-id>] [--dry-run]";

export interface BackfillCli {
  world?: string;
  dryRun: boolean;
}

/** Parse CLI flags; returns an error string for anything it doesn't know. */
export function parseCli(args: readonly string[]): BackfillCli | { error: string } {
  const cli: BackfillCli = { dryRun: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--dry-run") cli.dryRun = true;
    else if (arg === "--world") {
      const value = args[++i];
      if (!value || value.startsWith("--")) return { error: "--world needs a pack id" };
      cli.world = value;
    } else if (arg.startsWith("--world=")) {
      const value = arg.slice("--world=".length);
      if (!value) return { error: "--world needs a pack id" };
      cli.world = value;
    } else return { error: `Unknown argument: ${arg}` };
  }
  return cli;
}

type LocationShape = { id: string; images?: unknown };

/**
 * Location ids with no scene art — the same cache check the bulk tool makes
 * (accepted world media first, then the compiled pack's bundled images, with
 * the scene role's fallbacks).
 */
export async function locationsMissingArt(
  packId: string,
  pack: unknown,
  worldMedia: WorldMediaManager
): Promise<string[]> {
  const locations = (pack as { locations?: Record<string, LocationShape> }).locations ?? {};
  const missing: string[] = [];
  for (const location of Object.values(locations)) {
    const media = await worldMedia.listByEntity(packId, "location", location.id);
    const match = resolveWorldImage({
      worldId: packId,
      media,
      images: location.images,
      role: "scene",
    });
    if (!match) missing.push(location.id);
  }
  return missing;
}

/**
 * Run the backfill. Returns the process exit code instead of exiting so the
 * CLI can be driven in-process by tests.
 */
export async function main(args = process.argv.slice(2), repoRoot = REPO_ROOT): Promise<number> {
  const cli = parseCli(args);
  if ("error" in cli) {
    console.error(`${cli.error}\n${USAGE}`);
    return 2;
  }

  loadOfflineEnvironment(repoRoot);

  // Fail before opening the database or touching any world.
  let imageGen: (() => ImageGenConfig) | undefined;
  if (!cli.dryRun) {
    try {
      offlineImageGenConfig(repoRoot);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      return 1;
    }
    // Re-read on every generation, like the web route's runtime accessor.
    imageGen = () => offlineImageGenConfig(repoRoot);
  }

  const dataDir = offlineDataDir(repoRoot);
  const dbPath = process.env.MYTHX_DB_PATH || join(dataDir, "mythx.db");
  if (!existsSync(dbPath)) {
    console.error(`No database at ${dbPath}. Set RPG_MCP_DATA_DIR (or MYTHX_DB_PATH).`);
    return 1;
  }

  const db = getDb(dbPath);
  const worldPacks = new SqliteWorldPackManager(db);
  const worldMedia = new WorldMediaManager(dataDir);
  const context: ToolContext = {
    sessions: new SqliteSessionManager(db),
    worldPacks,
    worldMedia,
    eventBus: nullEventBus,
    getRules: createWorldRulesResolver(worldPacks),
    imageGen,
  };

  const packIds = cli.world ? [cli.world] : await worldPacks.list();
  if (packIds.length === 0) {
    console.log("No world packs installed.");
    return 0;
  }

  let stillMissing = 0;
  for (const packId of packIds) {
    const pack = await worldPacks.get(packId);
    if (!pack) {
      if (cli.world) {
        console.error(`World pack not found: ${packId}`);
        return 1;
      }
      console.log(`[${packId}] skipped: no compiled pack`);
      continue;
    }

    if (cli.dryRun) {
      const missing = await locationsMissingArt(packId, pack, worldMedia);
      const total = Object.keys(pack.locations ?? {}).length;
      console.log(
        `[${packId}] ${missing.length} of ${total} location(s) missing scene art` +
          (missing.length ? `: ${missing.join(", ")}` : "")
      );
      continue;
    }

    let result: GenerateWorldImagesOutput | undefined;
    try {
      result = await generateWorldImagesTool.handler(
        GenerateWorldImagesInputSchema.parse({ packId, entityTypes: ["location"] }),
        context
      );
    } catch (err) {
      console.error(
        `[${packId}] backfill failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (result) {
      console.log(
        `[${packId}] generated ${result.generated}, cached ${result.cached}, failed ${result.failed}`
      );
      const failedIds = result.details.filter((d) => d.status === "failed").map((d) => d.entityId);
      if (failedIds.length) console.log(`[${packId}]   failed: ${failedIds.join(", ")}`);
    }

    // Count what is actually still missing, whatever the tool reported.
    const missing = await locationsMissingArt(packId, pack, worldMedia);
    if (missing.length) {
      console.error(`[${packId}] still missing scene art: ${missing.join(", ")}`);
      stillMissing += missing.length;
    }
  }

  if (stillMissing > 0) {
    console.error(`${stillMissing} location(s) still missing scene art.`);
    return 1;
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error("Fatal:", err);
      process.exitCode = 1;
    }
  );
}
