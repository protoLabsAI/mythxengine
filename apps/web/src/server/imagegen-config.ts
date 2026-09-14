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

import { join } from "path";
import { atomicWriteJSON } from "@mythxengine/storage";
import {
  ImageGenSettingsSchema,
  readImageGenSettings as readSettings,
  resolveImageGenConfig,
  type ImageGenSettings,
} from "@mythxengine/tools";
import type { ImageGenProviderCapabilities } from "@mythxengine/types";
import { DATA_DIR } from "../lib/data-paths";

export { ImageGenSettingsSchema, DEFAULT_IMAGE_GEN_SETTINGS } from "@mythxengine/tools";
export type { ImageGenSettings } from "@mythxengine/tools";

function settingsPath(): string {
  return join(DATA_DIR, "imagegen-config.json");
}

export function readImageGenSettings(): ImageGenSettings {
  return readSettings(settingsPath());
}

export async function saveImageGenSettings(settings: ImageGenSettings): Promise<void> {
  await atomicWriteJSON(settingsPath(), ImageGenSettingsSchema.parse(settings));
}

export function getRuntimeImageGenConfig() {
  return resolveImageGenConfig(readImageGenSettings());
}

const unsupportedControls: ImageGenProviderCapabilities["controls"] = {
  negativePrompt: false,
  seed: false,
  steps: false,
  cfgScale: false,
  pixelCleanup: false,
  reducePalette: false,
  maxColors: false,
  pixelUpscale: false,
  img2img: false,
};

/** Public runtime identity and controls, without provider URLs or credentials. */
export function getRuntimeImageGenCapabilities(
  settings = readImageGenSettings()
): ImageGenProviderCapabilities {
  const config = resolveImageGenConfig(settings);
  if (config.imagesApi) {
    return {
      provider: "images-api",
      model: config.imagesApi.model,
      controls: { ...unsupportedControls },
    };
  }
  if (config.pixelgenUrl) {
    return {
      provider: "pixelgen",
      model: null,
      controls: {
        negativePrompt: true,
        seed: true,
        steps: true,
        cfgScale: true,
        pixelCleanup: true,
        reducePalette: true,
        maxColors: true,
        pixelUpscale: true,
        img2img: true,
      },
    };
  }
  return { provider: null, model: null, controls: { ...unsupportedControls } };
}
