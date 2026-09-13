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
import type { IWorldMediaManager, ISessionMediaManager, ImageGenConfig } from "@mythxengine/types";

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
  pixelUpscale?: number;
}

export interface PixelgenResult {
  imageBuffer: Buffer;
  seed: number;
  generationTimeMs: number;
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

      const data = (await response.json()) as { data: Array<{ b64_json: string }> };
      const imageBuffer = Buffer.from(data.data[0].b64_json, "base64");
      return { imageBuffer, seed: params.seed || 0, generationTimeMs: 0 };
    }

    // Direct pixelgen path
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
        quality: config.quality,
        pixel_cleanup: params.pixelCleanup ?? config.pixelCleanup,
        upscale_factor: params.pixelUpscale ?? config.upscaleFactor,
        seed: params.seed,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new ImageGenHttpError(response.status, text);
    }

    const seed = parseInt(response.headers.get("X-Seed") || String(params.seed || 0), 10);
    const generationTimeMs = parseInt(response.headers.get("X-Generation-Time-Ms") || "0", 10);
    const imageBuffer = Buffer.from(await response.arrayBuffer());

    return { imageBuffer, seed, generationTimeMs };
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
): Promise<{ imageUrl?: string; seed: number; generationTimeMs: number }> {
  if (!ctx.imageGen) throw new ImageGenUnavailableError();
  const result = await callPixelgen(params, ctx.imageGen());

  const mediaId = randomUUID();
  const prefix = params.filenamePrefix || "gen";
  const filename = `${prefix}_${mediaId.slice(0, 8)}_${result.seed}.png`;

  const entry = {
    id: mediaId,
    filename,
    mimeType: "image/png",
    entityType: params.entityType,
    entityId: params.entityId,
    role: params.imageRole,
    sizeBytes: result.imageBuffer.length,
    createdAt: new Date().toISOString(),
  };

  const isWorldEntity = params.worldPackId && params.entityId;

  if (isWorldEntity && ctx.worldMedia) {
    await ctx.worldMedia.save(params.worldPackId!, entry, result.imageBuffer);
    return {
      imageUrl: `/api/media/world/${params.worldPackId}/${filename}`,
      seed: result.seed,
      generationTimeMs: result.generationTimeMs,
    };
  }

  // Session media fallback
  if (ctx.sessionMedia) {
    await ctx.sessionMedia.save(params.sessionId, entry, result.imageBuffer);
    return {
      imageUrl: `/api/media/${params.sessionId}/${filename}`,
      seed: result.seed,
      generationTimeMs: result.generationTimeMs,
    };
  }

  // No storage available — return without imageUrl (callers handle gracefully)
  return {
    seed: result.seed,
    generationTimeMs: result.generationTimeMs,
  };
}
