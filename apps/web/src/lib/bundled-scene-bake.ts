/**
 * Background bake of missing location scene art for the bundled worlds.
 *
 * Bundled worlds ship without art (images are never committed), and the turn
 * never generates a location's scene — scene art belongs to the world. So the
 * user's own install makes it: after the bundled-pack import, and again when
 * an image provider is saved in Settings, every installed bundled world runs
 * the same per-world location bake as `pnpm worlds:backfill-scenes`
 * (`generate_world_images` with `entityTypes: ["location"]`), which skips any
 * location that already has scene art.
 *
 * Rules:
 * - Never blocks the caller: `startBundledSceneBake` returns immediately and
 *   the bake runs in the background.
 * - Never throws: every failure is logged and swallowed — a missing image is
 *   never an error.
 * - Runs only when an image provider is configured.
 * - One bake at a time per process. The in-flight marker lives on
 *   `globalThis` because Next bundles instrumentation and route handlers as
 *   separate module instances.
 */

import { generateWorldImagesTool, GenerateWorldImagesInputSchema } from "@mythxengine/tools";
import { getRuntimeImageGenConfig } from "../server/imagegen-config";
import { readBundledManifest } from "./bundled-manifest";
import { createSqliteToolContext, getWorldPackManager } from "./sqlite-tool-context";

const IN_FLIGHT = Symbol.for("mythx.bundledSceneBake.inFlight");

type BakeGlobal = typeof globalThis & { [IN_FLIGHT]?: Promise<void> };

/** True when Settings or the environment names an image provider. */
function imageProviderConfigured(): boolean {
  try {
    const config = getRuntimeImageGenConfig();
    return Boolean(config.pixelgenUrl || config.imagesApi);
  } catch (err) {
    console.error(
      "[bundled-scene-bake] could not read image settings:",
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

/**
 * Start the background bake unless one is already running or no provider is
 * configured. Returns the running bake's promise (it never rejects), or null
 * when nothing was started. Callers should not await it on a request path.
 */
export function startBundledSceneBake(): Promise<void> | null {
  const g = globalThis as BakeGlobal;
  if (g[IN_FLIGHT]) return null;
  if (!imageProviderConfigured()) return null;

  const bake = runBake()
    .catch((err: unknown) => {
      console.error("[bundled-scene-bake] bake failed:", err instanceof Error ? err.message : err);
    })
    .finally(() => {
      if (g[IN_FLIGHT] === bake) delete g[IN_FLIGHT];
    });
  g[IN_FLIGHT] = bake;
  return bake;
}

/** True while a bake started by `startBundledSceneBake` is running. */
export function isBundledSceneBakeRunning(): boolean {
  return Boolean((globalThis as BakeGlobal)[IN_FLIGHT]);
}

async function runBake(): Promise<void> {
  // Yield first so the caller (startup, a settings save) is never held up by
  // any synchronous work below.
  await Promise.resolve();

  const manifest = await readBundledManifest();
  if (!manifest || manifest.packs.length === 0) return;

  const installed = new Set(await getWorldPackManager().list());
  const ctx = createSqliteToolContext();

  for (const pack of manifest.packs) {
    if (!installed.has(pack.id)) continue;
    try {
      const result = await generateWorldImagesTool.handler(
        GenerateWorldImagesInputSchema.parse({ packId: pack.id, entityTypes: ["location"] }),
        ctx
      );
      if (result.generated > 0 || result.failed > 0) {
        console.info(
          `[bundled-scene-bake] ${pack.id}: generated ${result.generated}, ` +
            `cached ${result.cached}, failed ${result.failed}`
        );
      }
    } catch (err) {
      console.error(
        `[bundled-scene-bake] ${pack.id} failed:`,
        err instanceof Error ? err.message : err
      );
    }
  }
}
