/**
 * Pixelgen HTTP client — shared by all imagegen tools.
 *
 * The provider comes from the caller's `ImageGenConfig` on every call; this
 * module reads no environment. It used to read PIXELGEN_URL / IMAGE_API_URL
 * once at import, so scene art, portraits and item art never saw the URL a
 * player set in Settings, and fell back to a host that did not exist (#735).
 *
 * An OpenAI-compatible images endpoint is preferred when configured (for
 * example a gateway); otherwise direct pixelgen. With neither, generation is
 * refused with `ImageGenUnavailableError` — "nothing is configured" is a
 * different answer from "the provider failed", and it should never be sent
 * to a guessed default host.
 */

import { randomUUID } from "crypto";
import type {
  IWorldMediaManager,
  ISessionMediaManager,
  ImageGenConfig,
  ImageGenerationProvenance,
} from "@mythxengine/types";
import { readImageDimensions } from "./image-dimensions.js";
import {
  optionalDimensions,
  optionalInteger,
  optionalNonNegativeInteger,
  optionalNonNegativeNumber,
} from "./provider-metadata.js";

/** No image provider is configured — distinct from a provider that failed. */
export class ImageGenUnavailableError extends Error {
  readonly code = "IMAGE_GEN_UNAVAILABLE" as const;
  constructor() {
    super("No image provider is configured (Settings → Image Gen, or PIXELGEN_URL).");
    this.name = "ImageGenUnavailableError";
  }
}

/** The provider answered, but not with an image. Carries the HTTP status. */
export class ImageGenHttpError extends Error {
  constructor(
    readonly status: number,
    detail: string
  ) {
    super(`image provider HTTP ${status}: ${detail}`);
    this.name = "ImageGenHttpError";
  }
}

export interface PixelgenParams {
  prompt: string;
  /**
   * Negative prompt for SDXL guidance. Optional — defaults to empty string
   * (no negative constraints). Callers should pass getImageNegativePrompt(type)
   * from prompt-loader for template-driven negatives.
   */
  negativePrompt?: string;
  width: number;
  height: number;
  steps?: number;
  cfgScale?: number;
  seed?: number;
  pixelCleanup?: boolean;
  reducePalette?: boolean;
  maxColors?: number;
  pixelUpscale?: number;
  /**
   * Pixel-art cell size the cleanup downscales by. Defaults via
   * `effectivePixelScale`: the upscale factor when it is above 1 (output
   * comes back at exactly the requested size with the same chunkiness on
   * every image), `DEFAULT_PIXEL_SCALE` at factor 1 (cleanup still runs;
   * output comes back at its native pixel-grid size).
   */
  pixelScale?: number;
}

/**
 * Fixed pixel-art cell size used when the upscale factor is 1 and the caller
 * passes no explicit pixelScale. A cell size of 1 would mean "downscale by 1"
 * — pixelgen's cleanup pass would do nothing, so 1× ("none") would silently
 * return unclean art.
 */
export const DEFAULT_PIXEL_SCALE = 4;

/**
 * Resolve the pixel-art cell size (`pixel_scale`) sent to pixelgen. An
 * explicit pixelScale always wins. Otherwise the cell size follows the
 * upscale factor only while that factor is above 1; at 1 it falls back to
 * `DEFAULT_PIXEL_SCALE` so cleanup keeps working.
 */
export function effectivePixelScale(pixelUpscale: number, pixelScale?: number): number {
  if (pixelScale !== undefined) return pixelScale;
  return pixelUpscale > 1 ? pixelUpscale : DEFAULT_PIXEL_SCALE;
}

export interface PixelgenResult {
  imageBuffer: Buffer;
  width: number;
  height: number;
  seed: number | null;
  requestedSeed: number | null;
  /**
   * Provider-reported generation time. Omitted when the provider gives no
   * timing metadata (the OpenAI-compatible images path) — absent means
   * "not measured", never 0.
   */
  generationTimeMs?: number;
  provenance: ImageGenerationProvenance;
}

/**
 * Call the configured image backend and return the image buffer + metadata.
 * Uses the OpenAI-compatible images endpoint when `config.imagesApi` is set,
 * otherwise direct pixelgen. Per-call params override the configured
 * generation settings. Throws `ImageGenUnavailableError` when neither
 * backend is configured, `ImageGenHttpError` when the provider answers
 * non-OK, and the fetch error when it can't be reached or `timeoutMs`
 * (30s by default) runs out.
 */
export async function callPixelgen(
  params: PixelgenParams,
  config: ImageGenConfig,
  timeoutMs = 30_000
): Promise<PixelgenResult> {
  if (!config.imagesApi && !config.pixelgenUrl) throw new ImageGenUnavailableError();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (config.imagesApi) {
      const api = config.imagesApi;
      const response = await fetch(`${api.url}/v1/images/generations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${api.apiKey}`,
        },
        body: JSON.stringify({
          model: api.model,
          prompt: params.prompt,
          n: 1,
          size: `${params.width}x${params.height}`,
          response_format: "b64_json",
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new ImageGenHttpError(response.status, text);
      }

      const data = (await response.json()) as {
        created?: number;
        data: Array<{ b64_json: string; revised_prompt?: string }>;
      };
      const image = data.data[0];
      if (!image?.b64_json) throw new Error("Images API returned no image data");
      const imageBuffer = Buffer.from(image.b64_json, "base64");
      const outputDimensions = readImageDimensions(imageBuffer);
      const requestedSeed = params.seed ?? null;
      const provenance: ImageGenerationProvenance = {
        provider: "images-api",
        model: api.model,
        prompt: image.revised_prompt ?? params.prompt,
        requestedSeed,
        // OpenAI-compatible image responses do not define seed metadata.
        seed: null,
        requestedDimensions: { width: params.width, height: params.height },
        outputDimensions,
        // This protocol call only sends prompt, model, count, size, and response format.
        controls: {},
        ...(Number.isSafeInteger(data.created) && data.created! >= 0
          ? { providerMetadata: { providerCreatedAt: data.created } }
          : {}),
      };
      return {
        imageBuffer,
        ...outputDimensions,
        seed: null,
        requestedSeed,
        provenance,
      };
    }

    // Direct pixelgen path
    const pixelUpscale = params.pixelUpscale ?? config.upscaleFactor;
    const pixelScale = effectivePixelScale(pixelUpscale, params.pixelScale);
    const response = await fetch(`${config.pixelgenUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: params.prompt,
        // Empty string = no negative constraints. Callers should pass explicit per-type negatives.
        negative_prompt: params.negativePrompt || "",
        width: params.width,
        height: params.height,
        steps: params.steps ?? config.steps,
        cfg_scale: params.cfgScale ?? config.cfgScale,
        pixel_cleanup: params.pixelCleanup ?? config.pixelCleanup,
        reduce_palette: params.reducePalette ?? true,
        max_colors: params.maxColors ?? 64,
        upscale_factor: pixelUpscale,
        pixel_scale: pixelScale,
        seed: params.seed,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new ImageGenHttpError(response.status, text);
    }

    const seed = optionalInteger(response.headers.get("X-Seed"));
    const reportedGenerationTimeMs = optionalNonNegativeNumber(
      response.headers.get("X-Generation-Time-Ms")
    );
    const generationTimeMs = reportedGenerationTimeMs ?? 0;
    const imageBuffer = Buffer.from(await response.arrayBuffer());
    const outputDimensions = readImageDimensions(imageBuffer);
    const requestedSeed = params.seed ?? null;
    const nativeDimensions = optionalDimensions(response.headers.get("X-Native-Size"));
    const paletteColors = optionalNonNegativeInteger(response.headers.get("X-Palette-Colors"));
    const cleanupTimeMs = optionalNonNegativeNumber(response.headers.get("X-Cleanup-Time-Ms"));
    const provenance: ImageGenerationProvenance = {
      provider: "pixelgen",
      model: response.headers.get("X-Model"),
      prompt: params.prompt,
      requestedSeed,
      seed,
      requestedDimensions: { width: params.width, height: params.height },
      outputDimensions,
      controls: {
        negativePrompt: params.negativePrompt ?? "",
        steps: params.steps ?? config.steps,
        cfgScale: params.cfgScale ?? config.cfgScale,
        pixelCleanup: params.pixelCleanup ?? config.pixelCleanup,
        ...((params.pixelCleanup ?? config.pixelCleanup)
          ? {
              reducePalette: params.reducePalette ?? true,
              maxColors: params.maxColors ?? 64,
              pixelUpscale,
              pixelScale,
            }
          : {}),
      },
      ...(nativeDimensions ||
      paletteColors !== undefined ||
      cleanupTimeMs !== undefined ||
      reportedGenerationTimeMs !== undefined
        ? {
            providerMetadata: {
              ...(nativeDimensions ? { nativeDimensions } : {}),
              ...(paletteColors !== undefined ? { paletteColors } : {}),
              ...(cleanupTimeMs !== undefined ? { cleanupTimeMs } : {}),
              ...(reportedGenerationTimeMs !== undefined
                ? { generationTimeMs: reportedGenerationTimeMs }
                : {}),
            },
          }
        : {}),
    };

    return {
      imageBuffer,
      ...outputDimensions,
      seed,
      requestedSeed,
      generationTimeMs,
      provenance,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generate an image, save to world or session media, return the public URL.
 *
 * If worldPackId + entityId are provided, saves to world media (lazy-cache).
 * Otherwise saves to session media (runtime).
 */
export async function generateAndSave(
  params: PixelgenParams & {
    worldPackId?: string;
    sessionId: string;
    entityType?: string;
    entityId?: string;
    imageRole?: string;
    filenamePrefix?: string;
  },
  ctx: {
    worldMedia?: IWorldMediaManager;
    sessionMedia?: ISessionMediaManager;
    /** The provider, resolved now — see `ToolContext.imageGen`. */
    imageGen?: () => ImageGenConfig;
  }
): Promise<{
  imageUrl?: string;
  width: number;
  height: number;
  seed: number | null;
  requestedSeed: number | null;
  generationTimeMs?: number;
  provenance: ImageGenerationProvenance;
}> {
  if (!ctx.imageGen) throw new ImageGenUnavailableError();
  const result = await callPixelgen(params, ctx.imageGen());

  const mediaId = randomUUID();
  const prefix = params.filenamePrefix || "gen";
  const filename = `${prefix}_${mediaId}.png`;

  const entry = {
    id: mediaId,
    filename,
    mimeType: "image/png",
    entityType: params.entityType,
    entityId: params.entityId,
    role: params.imageRole,
    sizeBytes: result.imageBuffer.length,
    width: result.width,
    height: result.height,
    generation: result.provenance,
    createdAt: new Date().toISOString(),
  };

  const isWorldEntity = params.worldPackId && params.entityId;

  if (isWorldEntity && ctx.worldMedia) {
    await ctx.worldMedia.save(params.worldPackId!, entry, result.imageBuffer);
    return {
      imageUrl: `/api/media/world/${params.worldPackId}/${filename}`,
      ...resultMetadata(result),
    };
  }

  // Session media fallback
  if (ctx.sessionMedia) {
    await ctx.sessionMedia.save(params.sessionId, entry, result.imageBuffer);
    return {
      imageUrl: `/api/media/${params.sessionId}/${filename}`,
      ...resultMetadata(result),
    };
  }

  // No storage available — return without imageUrl (callers handle gracefully)
  return {
    ...resultMetadata(result),
  };
}

function resultMetadata(result: PixelgenResult) {
  return {
    width: result.width,
    height: result.height,
    seed: result.seed,
    requestedSeed: result.requestedSeed,
    ...(result.generationTimeMs !== undefined
      ? { generationTimeMs: result.generationTimeMs }
      : {}),
    provenance: result.provenance,
  };
}
