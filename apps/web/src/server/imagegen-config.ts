/**
 * Image generation settings — the server-side mirror of Settings → Image Gen.
 *
 * Persisted to `$RPG_MCP_DATA_DIR/imagegen-config.json` and read from disk on
 * every call, the same pattern as the LLM connections mirror. It used to live
 * in a module-level variable, which only the module instance that received
 * the POST could see: Next bundles route handlers separately, and the image
 * job handler runs in server.ts's own module graph. So a URL set in Settings
 * reached the config route and nowhere else, and scene art never consulted it
 * at all (#735).
 *
 * Resolution, highest first:
 *   1. the pixelgen URL the player set in Settings — an explicit choice wins
 *      over anything the environment says;
 *   2. IMAGE_API_URL (an OpenAI-compatible images endpoint), then
 *      PIXELGEN_URL, for operators;
 *   3. nothing — image generation is off, and the frame loop shows no art.
 *
 * There is deliberately no hardcoded default host. The previous default was a
 * machine on one developer's network, which every other install then waited
 * on.
 */

import { readFileSync } from "fs";
import { join } from "path";
import { z } from "zod";
import { atomicWriteJSON } from "@mythxengine/storage";
import type { ImageGenConfig } from "@mythxengine/types";
import { DATA_DIR } from "../lib/data-paths";

/** What the Settings tab stores and POSTs, validated strictly. */
export const ImageGenSettingsSchema = z
  .object({
    /** Empty means "not set here": fall through to the environment. */
    pixelgenUrl: z
      .string()
      .trim()
      .pipe(z.union([z.literal(""), z.string().url()])),
    steps: z.number().int().positive(),
    cfgScale: z.number().nonnegative(),
    quality: z.enum(["lightning", "standard", "high"]),
    pixelCleanup: z.boolean(),
    upscaleFactor: z.number().int().positive(),
  })
  .strict();

export type ImageGenSettings = z.infer<typeof ImageGenSettingsSchema>;

export const DEFAULT_IMAGE_GEN_SETTINGS: ImageGenSettings = {
  pixelgenUrl: "",
  steps: 4,
  cfgScale: 1.5,
  quality: "lightning",
  pixelCleanup: true,
  upscaleFactor: 4,
};

function settingsPath(): string {
  return join(DATA_DIR, "imagegen-config.json");
}

/** The saved Settings value, or the defaults when nothing has been saved. */
export function readImageGenSettings(): ImageGenSettings {
  let raw: string;
  try {
    raw = readFileSync(settingsPath(), "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { ...DEFAULT_IMAGE_GEN_SETTINGS };
    throw err;
  }
  // A stored file that no longer matches the schema is a bug at the writer,
  // not something every reader should quietly tolerate.
  return ImageGenSettingsSchema.parse(JSON.parse(raw));
}

/** Persist the Settings value where every process and bundle will read it. */
export async function saveImageGenSettings(settings: ImageGenSettings): Promise<void> {
  await atomicWriteJSON(settingsPath(), ImageGenSettingsSchema.parse(settings));
}

/**
 * Resolve the image provider for one generation. Read on every call, never
 * captured — a Settings change applies to the next image without a restart.
 */
export function getRuntimeImageGenConfig(): ImageGenConfig {
  const settings = readImageGenSettings();
  const generation = {
    steps: settings.steps,
    cfgScale: settings.cfgScale,
    quality: settings.quality,
    pixelCleanup: settings.pixelCleanup,
    upscaleFactor: settings.upscaleFactor,
  };

  if (settings.pixelgenUrl) {
    return { imagesApi: null, pixelgenUrl: settings.pixelgenUrl, ...generation };
  }

  const imagesApiUrl = process.env.IMAGE_API_URL;
  return {
    imagesApi: imagesApiUrl
      ? {
          url: imagesApiUrl,
          apiKey: process.env.IMAGE_API_KEY || "none",
          model: process.env.IMAGE_MODEL || "pixel-art",
        }
      : null,
    pixelgenUrl: process.env.PIXELGEN_URL || null,
    ...generation,
  };
}
