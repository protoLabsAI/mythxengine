/** Provider settings shared by web and offline callers; no app imports or cached environment. */
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { ImageGenConfig } from "@mythxengine/types";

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
    // Accepted only to migrate settings written before provider capabilities
    // replaced the quality preset. The transform strips it from current data.
    quality: z.enum(["lightning", "standard", "high"]).optional(),
    pixelCleanup: z.boolean(),
    upscaleFactor: z.number().int().positive(),
  })
  .strict()
  .transform(({ quality: _legacyQuality, ...settings }) => settings);

export type ImageGenSettings = z.infer<typeof ImageGenSettingsSchema>;

export const DEFAULT_IMAGE_GEN_SETTINGS: ImageGenSettings = {
  pixelgenUrl: "",
  steps: 4,
  cfgScale: 1.5,
  pixelCleanup: true,
  upscaleFactor: 4,
};

/** The saved Settings value, or the defaults when nothing has been saved. */
export function readImageGenSettings(path: string): ImageGenSettings {
  let raw: string;
  try {
    raw = readFileSync(path, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { ...DEFAULT_IMAGE_GEN_SETTINGS };
    throw err;
  }
  // A stored file that no longer matches the schema is a bug at the writer,
  // not something every reader should quietly tolerate.
  return ImageGenSettingsSchema.parse(JSON.parse(raw));
}

/**
 * Resolve supplied settings and current environment for one generation.
 * Callers reread settings before invoking this; no provider is cached here.
 */
export function resolveImageGenConfig(
  settings: ImageGenSettings,
  env: Record<string, string | undefined> = process.env
): ImageGenConfig {
  const generation = {
    steps: settings.steps,
    cfgScale: settings.cfgScale,
    pixelCleanup: settings.pixelCleanup,
    upscaleFactor: settings.upscaleFactor,
  };

  if (settings.pixelgenUrl) {
    return { imagesApi: null, pixelgenUrl: settings.pixelgenUrl, ...generation };
  }

  const imagesApiUrl = env.IMAGE_API_URL;
  return {
    imagesApi: imagesApiUrl
      ? {
          url: imagesApiUrl,
          apiKey: env.IMAGE_API_KEY || "none",
          model: env.IMAGE_MODEL || "pixel-art",
        }
      : null,
    pixelgenUrl: env.PIXELGEN_URL || null,
    ...generation,
  };
}
