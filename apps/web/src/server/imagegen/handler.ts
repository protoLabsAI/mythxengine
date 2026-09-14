/**
 * Server-side imagegen handler — calls pixelgen HTTP API directly.
 *
 * When the event bus receives an IMAGEGEN_REQUEST from a game client:
 * 1. Calls pixelgen /generate with the prompt + params
 * 2. Saves the resulting PNG to local filesystem via FileMediaManager
 * 3. Publishes IMAGEGEN_COMPLETE (or ERROR) back to the event bus
 *
 * Images served via /api/media/[sessionId]/[filename] route.
 */

import { randomUUID } from "crypto";
import { join } from "node:path";
import { FileMediaManager, WorldMediaManager } from "@mythxengine/storage";
import type { MediaEntry } from "@mythxengine/storage";
import { readImageDimensions } from "@mythxengine/tools";
import type { ImageGenerationProvenance } from "@mythxengine/types";
import { type EventBusProvider, type BusEvent } from "../eventBus";
import { DATA_DIR } from "../../lib/data-paths";
import { getSessionManager } from "../../lib/sqlite-tool-context";
import { getRuntimeImageGenConfig } from "../imagegen-config";
import {
  ImageGenJobStore,
  type ImageGenErrorCode,
  type ImageGenJobError,
  type ImageGenJobRecord,
  type ImageGenJobResult,
} from "./job-store";

const mediaManager = new FileMediaManager(DATA_DIR);
const worldMediaManager = new WorldMediaManager(DATA_DIR);
const DEFAULT_JOB_DEADLINE_MS = 2 * 60 * 1000;
const JOB_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

interface MediaWriter {
  save(ownerId: string, entry: MediaEntry, data: Buffer): Promise<unknown>;
}

export interface ImageGenHandlerOptions {
  jobStore?: ImageGenJobStore;
  fetch?: typeof globalThis.fetch;
  mediaManager?: MediaWriter;
  worldMediaManager?: MediaWriter;
  deadlineMs?: number;
  now?: () => number;
  randomUUID?: () => string;
  getConfig?: typeof getRuntimeImageGenConfig;
  resolveWorldPackId?: (sessionId: string) => Promise<string | null | undefined>;
}

interface ImageGenRuntime {
  jobStore: ImageGenJobStore;
  fetch: typeof globalThis.fetch;
  mediaManager: MediaWriter;
  worldMediaManager: MediaWriter;
  deadlineMs: number;
  now: () => number;
  randomUUID: () => string;
  getConfig: typeof getRuntimeImageGenConfig;
  resolveWorldPackId: (sessionId: string) => Promise<string | null | undefined>;
  active: Map<string, { controller: AbortController; requestId: string; sessionId: string }>;
}

function activeJobKey(sessionId: string, requestId: string): string {
  return JSON.stringify([sessionId, requestId]);
}

interface ImageGenPayload {
  requestId: string;
  mode: string;
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  seed?: number;
  sessionId?: string;
  characterId?: string;
  worldPackId?: string;
  entityType?: string;
  entityId?: string;
  imageRole?: string;
  pixelCleanup?: boolean;
  reducePalette?: boolean;
  maxColors?: number;
  pixelUpscale?: number;
  initImageUrl?: string;
  strength?: number;
}

function optionalInteger(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function optionalNonNegativeNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function optionalNonNegativeInteger(value: string | null): number | undefined {
  const parsed = optionalInteger(value);
  return parsed !== null && parsed >= 0 ? parsed : undefined;
}

function optionalDimensions(value: string | null) {
  const match = value?.match(/^(\d+)x(\d+)$/);
  if (!match) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : undefined;
}

function publishProgress(
  eventBus: EventBusProvider,
  sessionId: string,
  requestId: string,
  phase: string,
  step: number,
  totalSteps: number,
  progress: number,
  message: string
) {
  const event: BusEvent = {
    id: `imagegen_progress_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: "IMAGEGEN_PROGRESS",
    channel: `imagegen:${requestId}:progress`,
    timestamp: Date.now(),
    source: { type: "server" as const },
    sessionId,
    payload: { requestId, phase, step, totalSteps, progress, message },
  };
  eventBus.publish(event.channel, event);
}

function publishComplete(eventBus: EventBusProvider, sessionId: string, result: ImageGenJobResult) {
  const { requestId } = result;
  const event: BusEvent = {
    id: `imagegen_complete_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: "IMAGEGEN_COMPLETE",
    channel: `imagegen:${requestId}:progress`,
    timestamp: Date.now(),
    source: { type: "server" as const },
    sessionId,
    payload: result,
  };
  eventBus.publish(event.channel, event);
}

function publishError(
  eventBus: EventBusProvider,
  sessionId: string,
  requestId: string,
  error: string,
  code: ImageGenErrorCode = "GPU_ERROR"
) {
  const event: BusEvent = {
    id: `imagegen_error_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: "IMAGEGEN_ERROR",
    channel: `imagegen:${requestId}:progress`,
    timestamp: Date.now(),
    source: { type: "server" as const },
    sessionId,
    payload: { requestId, error, code },
  };
  eventBus.publish(event.channel, event);
}

function publishJobStatus(eventBus: EventBusProvider, job: ImageGenJobRecord): void {
  if (job.status === "complete" && job.result) {
    publishComplete(eventBus, job.sessionId, job.result);
    return;
  }
  if ((job.status === "error" || job.status === "cancelled") && job.error) {
    publishError(eventBus, job.sessionId, job.requestId, job.error.error, job.error.code);
    return;
  }
  publishProgress(
    eventBus,
    job.sessionId,
    job.requestId,
    job.status === "committing" ? "uploading" : "generating",
    0,
    4,
    job.status === "committing" ? 90 : 10,
    job.status === "committing" ? "Saving image..." : "Generation is still running"
  );
}

async function processRequest(
  eventBus: EventBusProvider,
  payload: ImageGenPayload,
  ownerSessionId: string,
  runtime: ImageGenRuntime
) {
  const { requestId } = payload;
  const sessionId = ownerSessionId;
  const controller = new AbortController();
  const jobKey = activeJobKey(ownerSessionId, requestId);
  runtime.active.set(jobKey, { controller, requestId, sessionId: ownerSessionId });
  const deadlineError: ImageGenJobError = {
    requestId,
    error: `Image generation timed out after ${runtime.deadlineMs}ms; retry the request`,
    code: "TIMEOUT",
  };
  const deadline = setTimeout(() => {
    if (runtime.jobStore.fail(deadlineError, ownerSessionId, runtime.now(), ["running"])) {
      controller.abort(deadlineError.error);
      publishError(eventBus, ownerSessionId, requestId, deadlineError.error, deadlineError.code);
    }
  }, runtime.deadlineMs);

  try {
    // 1. Send generating progress
    publishProgress(
      eventBus,
      ownerSessionId,
      requestId,
      "generating",
      0,
      payload.steps,
      10,
      "Generating via pixelgen..."
    );

    // 2. Call pixelgen HTTP API
    // Read per request so a Settings change applies to the next job. This
    // handler speaks pixelgen's API only; an images-API-only setup has no
    // pixelgen URL and is refused here rather than sent to a guessed host.
    const igCfg = runtime.getConfig();
    if (!igCfg.pixelgenUrl) {
      throw new Error("No pixelgen server is configured (Settings → Image Gen, or PIXELGEN_URL)");
    }
    const pixelgenUrl = igCfg.pixelgenUrl;
    let response: globalThis.Response;

    if (payload.mode === "img2img" && payload.initImageUrl) {
      // img2img: download the init image, then POST as multipart to /generate/img2img
      const initRes = await runtime.fetch(payload.initImageUrl, { signal: controller.signal });
      if (!initRes.ok) throw new Error(`Failed to fetch init image: ${initRes.status}`);
      const initBlob = await initRes.blob();

      const form = new FormData();
      form.append("image", initBlob, "init.png");
      form.append("prompt", payload.prompt);
      form.append("negative_prompt", payload.negativePrompt || "");
      form.append("width", String(payload.width));
      form.append("height", String(payload.height));
      form.append("steps", String(payload.steps));
      form.append("cfg_scale", String(payload.cfgScale));
      if (payload.seed !== undefined) form.append("seed", String(payload.seed));
      form.append("strength", String(payload.strength ?? 0.5));
      form.append("pixel_cleanup", String(payload.pixelCleanup ?? true));
      form.append("reduce_palette", String(payload.reducePalette ?? true));
      form.append("max_colors", String(payload.maxColors ?? 64));
      form.append("upscale_factor", String(payload.pixelUpscale ?? 4));

      response = await runtime.fetch(`${pixelgenUrl}/generate/img2img`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
    } else {
      // txt2img: JSON POST to /generate
      const params: Record<string, unknown> = {
        prompt: payload.prompt,
        negative_prompt: payload.negativePrompt || "",
        width: payload.width,
        height: payload.height,
        steps: payload.steps,
        cfg_scale: payload.cfgScale,
        seed: payload.seed,
        pixel_cleanup: payload.pixelCleanup ?? true,
        upscale_factor: payload.pixelUpscale ?? 4,
      };

      if (payload.reducePalette !== undefined) {
        params.reduce_palette = payload.reducePalette;
      }
      if (payload.maxColors !== undefined) {
        params.max_colors = payload.maxColors;
      }

      response = await runtime.fetch(`${pixelgenUrl}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
        signal: controller.signal,
      });
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`pixelgen returned ${response.status}: ${text}`);
    }

    // 3. Decode the returned bytes before committing. Cleanup can resize the
    // image, so requested dimensions and optional response headers are not
    // authoritative.
    const imageBuffer = Buffer.from(await response.arrayBuffer());
    const outputDimensions = readImageDimensions(imageBuffer);
    const seed = optionalInteger(response.headers.get("X-Seed"));
    const requestedSeed = payload.seed ?? null;
    const reportedGenerationTimeMs = optionalNonNegativeNumber(
      response.headers.get("X-Generation-Time-Ms")
    );
    const generationTimeMs = reportedGenerationTimeMs ?? 0;
    const nativeDimensions = optionalDimensions(response.headers.get("X-Native-Size"));
    const paletteColors = optionalNonNegativeInteger(response.headers.get("X-Palette-Colors"));
    const cleanupTimeMs = optionalNonNegativeNumber(response.headers.get("X-Cleanup-Time-Ms"));
    const provenance: ImageGenerationProvenance = {
      provider: "pixelgen",
      model: response.headers.get("X-Model"),
      prompt: payload.prompt,
      requestedSeed,
      seed,
      requestedDimensions: { width: payload.width, height: payload.height },
      outputDimensions,
      controls: {
        negativePrompt: payload.negativePrompt ?? "",
        steps: payload.steps,
        cfgScale: payload.cfgScale,
        pixelCleanup: payload.pixelCleanup ?? true,
        ...((payload.pixelCleanup ?? true)
          ? {
              reducePalette: payload.reducePalette ?? true,
              maxColors: payload.maxColors ?? 64,
              pixelUpscale: payload.pixelUpscale ?? 4,
            }
          : {}),
        ...(payload.mode === "img2img" ? { strength: payload.strength ?? 0.5 } : {}),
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
    if (!runtime.jobStore.beginCommit(requestId, ownerSessionId, runtime.now())) return;

    // 4. Save to local filesystem via FileMediaManager. Publish this only
    // after the commit transition, so a terminal cancellation/timeout remains
    // the final event even when a provider ignores abort and resolves late.
    publishProgress(
      eventBus,
      ownerSessionId,
      requestId,
      "uploading",
      payload.steps,
      payload.steps,
      90,
      "Saving image..."
    );

    // Completion wins once commit begins. Cancellation is accepted only while
    // provider/download work is running, so an accepted cancel can never be
    // followed by a media write or success event.
    const mediaId = runtime.randomUUID();
    const filename = `gen_${mediaId}.png`;

    const entry: MediaEntry = {
      id: mediaId,
      filename,
      mimeType: "image/png",
      entityType: payload.entityType as MediaEntry["entityType"],
      entityId: payload.entityId,
      role: payload.imageRole,
      sizeBytes: imageBuffer.length,
      width: outputDimensions.width,
      height: outputDimensions.height,
      generation: provenance,
      createdAt: new Date().toISOString(),
    };

    let imageUrl: string;

    // Accept a world-media destination only when the socket owns the world
    // directly or its authoritative gameplay session belongs to that world.
    const ownedWorldPackId =
      payload.entityId && payload.worldPackId
        ? payload.worldPackId === ownerSessionId
          ? ownerSessionId
          : await runtime.resolveWorldPackId(ownerSessionId)
        : undefined;
    const isWorldEntity =
      payload.entityId && payload.worldPackId && payload.worldPackId === ownedWorldPackId;

    if (isWorldEntity) {
      await runtime.worldMediaManager.save(payload.worldPackId!, entry, imageBuffer);
      imageUrl = `/api/media/world/${payload.worldPackId}/${filename}`;
    } else {
      await runtime.mediaManager.save(sessionId, entry, imageBuffer);
      imageUrl = `/api/media/${sessionId}/${filename}`;
    }

    // 5. Publish completion
    const result: ImageGenJobResult = {
      requestId,
      imageUrl,
      mediaId,
      width: outputDimensions.width,
      height: outputDimensions.height,
      seed,
      requestedSeed,
      generationTimeMs,
      provenance,
    };
    if (!runtime.jobStore.complete(result, ownerSessionId, runtime.now())) {
      throw new Error("Image generation completion could not be committed");
    }
    publishComplete(eventBus, ownerSessionId, result);

    console.log(
      `[ImageGen] Completed ${requestId}: ${outputDimensions.width}x${outputDimensions.height} in ${generationTimeMs}ms`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const error: ImageGenJobError = { requestId, error: message, code: "GPU_ERROR" };
    if (runtime.jobStore.fail(error, ownerSessionId, runtime.now())) {
      console.error(`[ImageGen] Failed ${requestId}:`, message);
      publishError(eventBus, ownerSessionId, requestId, message, error.code);
    }
  } finally {
    clearTimeout(deadline);
    if (runtime.active.get(jobKey)?.controller === controller) runtime.active.delete(jobKey);
  }
}

/**
 * Start the imagegen handler — subscribes to imagegen:requests on the event bus
 * and processes requests directly via pixelgen HTTP API.
 *
 * Returns an unsubscribe function.
 */
export function startImageGenHandler(
  eventBus: EventBusProvider,
  options: ImageGenHandlerOptions = {}
): () => void {
  const now = options.now ?? Date.now;
  const jobStore = options.jobStore ?? new ImageGenJobStore(join(DATA_DIR, "imagegen-jobs.sqlite"));
  const runtime: ImageGenRuntime = {
    jobStore,
    fetch: options.fetch ?? globalThis.fetch,
    mediaManager: options.mediaManager ?? mediaManager,
    worldMediaManager: options.worldMediaManager ?? worldMediaManager,
    deadlineMs: options.deadlineMs ?? DEFAULT_JOB_DEADLINE_MS,
    now,
    randomUUID: options.randomUUID ?? randomUUID,
    getConfig: options.getConfig ?? getRuntimeImageGenConfig,
    resolveWorldPackId:
      options.resolveWorldPackId ??
      (async (sessionId) => (await getSessionManager().get(sessionId))?.worldPackId),
    active: new Map(),
  };
  jobStore.recoverInterrupted(now());
  jobStore.pruneTerminal(now() - JOB_RETENTION_MS);

  const initial = runtime.getConfig().pixelgenUrl;
  console.log(
    `[ImageGen] Handler started — pixelgen ${initial ? `at ${initial}` : "not configured"} (re-read per request)`
  );

  const unsub = eventBus.subscribe("imagegen:requests", (event: BusEvent) => {
    const request = event.payload as { requestId?: string } | undefined;
    const requestId = request?.requestId;
    const ownerSessionId = event.sessionId || "standalone";

    if (event.type === "IMAGEGEN_STATUS") {
      if (!requestId) return;
      const job = jobStore.get(requestId, ownerSessionId);
      if (job) publishJobStatus(eventBus, job);
      else
        publishError(
          eventBus,
          ownerSessionId,
          requestId,
          "No saved image generation status; retry",
          "TIMEOUT"
        );
      return;
    }

    if (event.type === "IMAGEGEN_CANCEL") {
      if (!requestId) return;
      const job = jobStore.cancel(requestId, ownerSessionId, now());
      if (!job) {
        publishError(
          eventBus,
          ownerSessionId,
          requestId,
          "No saved image generation status; retry",
          "TIMEOUT"
        );
        return;
      }
      if (job.status === "cancelled") {
        runtime.active
          .get(activeJobKey(ownerSessionId, requestId))
          ?.controller.abort(job.error?.error);
      }
      publishJobStatus(eventBus, job);
      return;
    }

    if (event.type !== "IMAGEGEN_REQUEST") return;

    const payload = event.payload as ImageGenPayload;
    if (!payload?.requestId || !payload?.prompt) {
      console.warn("[ImageGen] Invalid request payload, skipping");
      return;
    }

    if (!jobStore.start(payload.requestId, ownerSessionId, now(), now() + runtime.deadlineMs)) {
      const existing = jobStore.get(payload.requestId, ownerSessionId);
      if (existing) publishJobStatus(eventBus, existing);
      return;
    }

    // Process async — don't block the event bus
    processRequest(eventBus, payload, ownerSessionId, runtime).catch((err) => {
      console.error("[ImageGen] Unhandled error:", err);
    });
  });

  return () => {
    unsub();
    for (const activeJob of runtime.active.values()) {
      const error: ImageGenJobError = {
        requestId: activeJob.requestId,
        error: "Image generation was interrupted; retry the request",
        code: "TIMEOUT",
      };
      if (jobStore.fail(error, activeJob.sessionId, now(), ["running"])) {
        publishError(eventBus, activeJob.sessionId, activeJob.requestId, error.error, error.code);
      }
      activeJob.controller.abort("Image handler stopped");
    }
    runtime.active.clear();
  };
}
