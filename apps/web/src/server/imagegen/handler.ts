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
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FileMediaManager, WorldMediaManager } from "@mythxengine/storage";
import type { MediaEntry } from "@mythxengine/storage";
import {
  effectivePixelScale,
  optionalDimensions,
  optionalInteger,
  optionalNonNegativeInteger,
  optionalNonNegativeNumber,
  readImageDimensions,
} from "@mythxengine/tools";
import type { ImageGenConfig, ImageGenerationProvenance } from "@mythxengine/types";
import { z } from "zod";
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

type ReadFile = (path: string) => Promise<Buffer>;

export interface ImageGenHandlerOptions {
  jobStore?: ImageGenJobStore;
  fetch?: typeof globalThis.fetch;
  mediaManager?: MediaWriter;
  worldMediaManager?: MediaWriter;
  readFile?: ReadFile;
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
  readFile: ReadFile;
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

const STORAGE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const IMAGE_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,191}\.(?:png|jpe?g|webp|gif)$/i;
const APP_MEDIA_URL =
  /^\/api\/media\/(?:world\/)?[A-Za-z0-9][A-Za-z0-9._-]{0,127}\/[A-Za-z0-9][A-Za-z0-9._-]{0,191}\.(?:png|jpe?g|webp|gif)$/i;

const ImageGenPayloadSchema = z
  .object({
    requestId: z.string().min(1).max(128),
    mode: z.enum(["txt2img", "img2img"]).default("txt2img"),
    prompt: z.string().min(1).max(4_000),
    negativePrompt: z.string().max(4_000).optional(),
    width: z.number().int().min(64).max(2_048),
    height: z.number().int().min(64).max(2_048),
    steps: z.number().int().min(1).max(100).default(4),
    cfgScale: z.number().finite().min(0).max(30).default(1.5),
    seed: z.number().int().min(0).max(2_147_483_647).optional(),
    sessionId: z.string().max(128).optional(),
    characterId: z.string().max(128).optional(),
    worldPackId: z.string().regex(STORAGE_SEGMENT).optional(),
    entityType: z
      .enum(["world", "archetype", "npc", "monster", "location", "item", "encounter", "faction"])
      .optional(),
    entityId: z.string().max(128).optional(),
    imageRole: z.enum(["portrait", "fullBody", "icon", "banner", "scene", "token"]).optional(),
    pixelCleanup: z.boolean().optional(),
    reducePalette: z.boolean().optional(),
    maxColors: z.number().int().min(4).max(128).optional(),
    pixelUpscale: z.number().int().min(1).max(8).optional(),
    initImageUrl: z.string().max(512).regex(APP_MEDIA_URL).optional(),
    strength: z.number().finite().min(0.25).max(0.75).optional(),
  })
  .superRefine((payload, context) => {
    if (payload.mode === "img2img" && !payload.initImageUrl) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["initImageUrl"],
        message: "img2img requires an app-owned reference image",
      });
    }
  });

type ImageGenPayload = z.infer<typeof ImageGenPayloadSchema>;

/**
 * An error this handler raised itself (configuration, authorization,
 * storage, internal state), carrying the honest code for it. Anything
 * else that escapes processRequest came out of the provider call and
 * reports GPU_ERROR — #873's latency spans read these codes, so a
 * refused request or a server-side fault must never masquerade as a
 * provider failure.
 */
class ClassifiedImageGenError extends Error {
  constructor(
    message: string,
    readonly code: ImageGenErrorCode
  ) {
    super(message);
    this.name = "ClassifiedImageGenError";
  }
}

/**
 * One-line reason for an unreadable imagegen-config.json, built from Zod issue
 * codes and paths (or a non-Zod error's own message) — never from the stored
 * values, so no URL or credential reaches a log line or a bus payload.
 */
function invalidSettingsReason(err: unknown): string {
  if (err instanceof z.ZodError) {
    return err.issues
      .map((issue) => {
        const where =
          issue.code === "unrecognized_keys" ? issue.keys.join(", ") : issue.path.join(".");
        return where ? `${issue.code}: ${where}` : issue.code;
      })
      .join("; ");
  }
  return err instanceof Error ? err.message : String(err);
}

/**
 * Run a storage-side step (media write, session lookup) and classify its
 * failure as STORAGE_ERROR where it happens. Without this, a disk or
 * database fault — including one after the provider already answered —
 * would fall through the catch-all and be blamed on the provider.
 */
async function storageStep<T>(work: () => Promise<T>, failure: string): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof ClassifiedImageGenError) throw err;
    console.error(`[ImageGen] ${failure}:`, err);
    throw new ClassifiedImageGenError(failure, "STORAGE_ERROR");
  }
}

function imageMimeType(filename: string): string {
  const extension = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".webp") return "image/webp";
  if (extension === ".gif") return "image/gif";
  return "image/png";
}

async function loadOwnedInitImage(
  initImageUrl: string,
  ownerSessionId: string,
  runtime: ImageGenRuntime
): Promise<{ bytes: Buffer; filename: string; mimeType: string }> {
  if (
    !STORAGE_SEGMENT.test(ownerSessionId) ||
    initImageUrl.includes("?") ||
    initImageUrl.includes("#")
  ) {
    throw new ClassifiedImageGenError(
      "Reference image must be owned by the active session",
      "INVALID_PARAMS"
    );
  }

  const segments = initImageUrl.split("/");
  let path: string;
  let filename: string;

  if (
    segments.length === 5 &&
    segments[0] === "" &&
    segments[1] === "api" &&
    segments[2] === "media" &&
    segments[3] === ownerSessionId &&
    IMAGE_FILENAME.test(segments[4] ?? "")
  ) {
    filename = segments[4]!;
    path = join(DATA_DIR, "sessions", ownerSessionId, "media", filename);
  } else if (
    segments.length === 6 &&
    segments[0] === "" &&
    segments[1] === "api" &&
    segments[2] === "media" &&
    segments[3] === "world" &&
    STORAGE_SEGMENT.test(segments[4] ?? "") &&
    IMAGE_FILENAME.test(segments[5] ?? "")
  ) {
    const packId = segments[4]!;
    const ownedPackId =
      packId === ownerSessionId
        ? ownerSessionId
        : await storageStep(
            () => runtime.resolveWorldPackId(ownerSessionId),
            "Session's world pack could not be resolved from storage"
          );
    if (packId !== ownedPackId) {
      throw new ClassifiedImageGenError(
        "Reference image must belong to the active session's world pack",
        "INVALID_PARAMS"
      );
    }
    filename = segments[5]!;
    path = join(DATA_DIR, "worlds", packId, "media", filename);
  } else {
    throw new ClassifiedImageGenError(
      "Reference image must use an app-owned media URL",
      "INVALID_PARAMS"
    );
  }

  let bytes: Buffer;
  try {
    bytes = await runtime.readFile(path);
  } catch (err) {
    const fsCode = err instanceof Error ? (err as NodeJS.ErrnoException).code : undefined;
    if (fsCode === "ENOENT" || fsCode === "ENOTDIR") {
      throw new ClassifiedImageGenError(
        "Reference image was not found in the session's media",
        "INVALID_PARAMS"
      );
    }
    // EACCES, EIO, ...: the file may well exist — the server failed to read
    // it, so this is a storage fault, not a bad request.
    console.error(`[ImageGen] Failed to read reference image ${path}:`, err);
    throw new ClassifiedImageGenError(
      "Reference image could not be read from media storage",
      "STORAGE_ERROR"
    );
  }
  return { bytes, filename, mimeType: imageMimeType(filename) };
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
    // A stored settings file the schema rejects fails the job the same way an
    // absent provider does — a misconfiguration, never a provider fault.
    let igCfg: ImageGenConfig;
    try {
      igCfg = runtime.getConfig();
    } catch (err) {
      throw new ClassifiedImageGenError(
        `Image generation settings are invalid (${invalidSettingsReason(err)}); fix Settings → Image Gen`,
        "INVALID_PARAMS"
      );
    }
    if (!igCfg.pixelgenUrl) {
      throw new ClassifiedImageGenError(
        "No pixelgen server is configured (Settings → Image Gen, or PIXELGEN_URL)",
        "INVALID_PARAMS"
      );
    }
    const pixelgenUrl = igCfg.pixelgenUrl;
    // Cell size follows the upscale factor above 1 (output keeps the
    // requested size); at 1× it falls back to a fixed cell size so cleanup
    // still runs. Computed once so provenance matches what was sent.
    const pixelUpscale = payload.pixelUpscale ?? 4;
    const pixelScale = effectivePixelScale(pixelUpscale);
    let response: globalThis.Response;

    if (payload.mode === "img2img" && payload.initImageUrl) {
      // Resolve only immutable media owned by this session (or its world pack).
      // Loading from the storage root avoids turning the event handler into an
      // arbitrary network fetch primitive.
      const initImage = await loadOwnedInitImage(payload.initImageUrl, ownerSessionId, runtime);
      const initBlob = new Blob([Uint8Array.from(initImage.bytes)], { type: initImage.mimeType });

      const form = new FormData();
      form.append("image", initBlob, initImage.filename);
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
      form.append("upscale_factor", String(pixelUpscale));
      form.append("pixel_scale", String(pixelScale));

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
        upscale_factor: pixelUpscale,
        pixel_scale: pixelScale,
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
              pixelUpscale,
              pixelScale,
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
          : await storageStep(
              () => runtime.resolveWorldPackId(ownerSessionId),
              "Session's world pack could not be resolved from storage"
            )
        : undefined;
    const isWorldEntity =
      payload.entityId && payload.worldPackId && payload.worldPackId === ownedWorldPackId;

    if (isWorldEntity) {
      await storageStep(
        () => runtime.worldMediaManager.save(payload.worldPackId!, entry, imageBuffer),
        "Generated image could not be saved to world media storage"
      );
      imageUrl = `/api/media/world/${payload.worldPackId}/${filename}`;
    } else {
      await storageStep(
        () => runtime.mediaManager.save(sessionId, entry, imageBuffer),
        "Generated image could not be saved to session media storage"
      );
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
      // A terminal transition (cancel/timeout/interruption) won the commit
      // race and already published its own code — not a provider failure.
      throw new ClassifiedImageGenError(
        "Image generation completion could not be committed",
        "CANCELLED"
      );
    }
    publishComplete(eventBus, ownerSessionId, result);

    console.log(
      `[ImageGen] Completed ${requestId}: ${outputDimensions.width}x${outputDimensions.height} in ${generationTimeMs}ms`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const code = err instanceof ClassifiedImageGenError ? err.code : "GPU_ERROR";
    const error: ImageGenJobError = { requestId, error: message, code };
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
    readFile: options.readFile ?? readFile,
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

  // Broken stored settings turn image generation off; they must not stop the
  // server (startImageGenHandler is on main()'s startup path). Each job
  // re-reads the file, so fixing it in Settings recovers without a restart.
  try {
    const initial = runtime.getConfig().pixelgenUrl;
    console.log(
      `[ImageGen] Handler started — pixelgen ${initial ? `at ${initial}` : "not configured"} (re-read per request)`
    );
  } catch (err) {
    console.warn(
      `[ImageGen] Handler started — image generation unconfigured: invalid image generation settings (${invalidSettingsReason(err)})`
    );
  }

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

    const parsedPayload = ImageGenPayloadSchema.safeParse(event.payload);
    if (!parsedPayload.success) {
      const invalidRequestId =
        typeof requestId === "string" && requestId.length > 0 && requestId.length <= 128
          ? requestId
          : "invalid-request";
      console.warn("[ImageGen] Invalid request payload", parsedPayload.error.flatten());
      publishError(
        eventBus,
        ownerSessionId,
        invalidRequestId,
        "Invalid image generation request",
        "INVALID_PARAMS"
      );
      return;
    }
    const payload = parsedPayload.data;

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
