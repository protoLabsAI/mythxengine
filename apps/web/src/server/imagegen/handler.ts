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
import { FileMediaManager, WorldMediaManager } from "@mythxengine/storage";
import type { MediaEntry } from "@mythxengine/storage";
import { type EventBusProvider, type BusEvent } from "../eventBus";
import { DATA_DIR } from "../../lib/data-paths";
import { getRuntimeImageGenConfig } from "../imagegen-config";

const mediaManager = new FileMediaManager(DATA_DIR);
const worldMediaManager = new WorldMediaManager(DATA_DIR);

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
  quality: string;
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

function publishProgress(
  eventBus: EventBusProvider,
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
    payload: { requestId, phase, step, totalSteps, progress, message },
  };
  eventBus.publish(event.channel, event);
}

function publishComplete(
  eventBus: EventBusProvider,
  requestId: string,
  imageUrl: string,
  mediaId: string,
  width: number,
  height: number,
  seed: number,
  generationTimeMs: number
) {
  const event: BusEvent = {
    id: `imagegen_complete_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: "IMAGEGEN_COMPLETE",
    channel: `imagegen:${requestId}:progress`,
    timestamp: Date.now(),
    source: { type: "server" as const },
    payload: { requestId, imageUrl, mediaId, width, height, seed, generationTimeMs },
  };
  eventBus.publish(event.channel, event);
}

function publishError(
  eventBus: EventBusProvider,
  requestId: string,
  error: string,
  code: string = "GPU_ERROR"
) {
  const event: BusEvent = {
    id: `imagegen_error_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: "IMAGEGEN_ERROR",
    channel: `imagegen:${requestId}:progress`,
    timestamp: Date.now(),
    source: { type: "server" as const },
    payload: { requestId, error, code },
  };
  eventBus.publish(event.channel, event);
}

async function processRequest(eventBus: EventBusProvider, payload: ImageGenPayload) {
  const { requestId } = payload;
  const sessionId = payload.sessionId || "standalone";

  try {
    // 1. Send generating progress
    publishProgress(
      eventBus,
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
    const igCfg = getRuntimeImageGenConfig();
    if (!igCfg.pixelgenUrl) {
      throw new Error("No pixelgen server is configured (Settings → Image Gen, or PIXELGEN_URL)");
    }
    const pixelgenUrl = igCfg.pixelgenUrl;
    let response: globalThis.Response;

    if (payload.mode === "img2img" && payload.initImageUrl) {
      // img2img: download the init image, then POST as multipart to /generate/img2img
      const initRes = await fetch(payload.initImageUrl);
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

      response = await fetch(`${pixelgenUrl}/generate/img2img`, {
        method: "POST",
        body: form,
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
        quality: payload.quality || "lightning",
        pixel_cleanup: payload.pixelCleanup ?? true,
        upscale_factor: payload.pixelUpscale ?? 4,
      };

      if (payload.reducePalette !== undefined) {
        params.reduce_palette = payload.reducePalette;
      }
      if (payload.maxColors !== undefined) {
        params.max_colors = payload.maxColors;
      }

      response = await fetch(`${pixelgenUrl}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`pixelgen returned ${response.status}: ${text}`);
    }

    // 3. Extract metadata from headers
    const seed = parseInt(response.headers.get("X-Seed") || String(payload.seed || 0), 10);
    const generationTimeMs = parseInt(response.headers.get("X-Generation-Time-Ms") || "0", 10);

    // 4. Save to local filesystem via FileMediaManager
    publishProgress(
      eventBus,
      requestId,
      "uploading",
      payload.steps,
      payload.steps,
      90,
      "Saving image..."
    );

    const imageBuffer = Buffer.from(await response.arrayBuffer());
    const mediaId = randomUUID();
    const filename = `gen_${requestId.slice(0, 8)}_${seed}.png`;

    const entry: MediaEntry = {
      id: mediaId,
      filename,
      mimeType: "image/png",
      entityType: payload.entityType as MediaEntry["entityType"],
      entityId: payload.entityId,
      role: payload.imageRole,
      sizeBytes: imageBuffer.length,
      createdAt: new Date().toISOString(),
    };

    let imageUrl: string;

    const isWorldEntity = payload.entityId && payload.worldPackId;

    if (isWorldEntity) {
      await worldMediaManager.save(payload.worldPackId!, entry, imageBuffer);
      imageUrl = `/api/media/world/${payload.worldPackId}/${filename}`;
    } else {
      await mediaManager.save(sessionId, entry, imageBuffer);
      imageUrl = `/api/media/${sessionId}/${filename}`;
    }

    // 5. Get image dimensions from pixelgen response headers or payload
    const width = parseInt(response.headers.get("X-Width") || String(payload.width), 10);
    const height = parseInt(response.headers.get("X-Height") || String(payload.height), 10);

    // 6. Publish completion
    publishComplete(eventBus, requestId, imageUrl, mediaId, width, height, seed, generationTimeMs);

    console.log(`[ImageGen] Completed ${requestId}: ${width}x${height} in ${generationTimeMs}ms`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[ImageGen] Failed ${requestId}:`, message);
    publishError(eventBus, requestId, message);
  }
}

/**
 * Start the imagegen handler — subscribes to imagegen:requests on the event bus
 * and processes requests directly via pixelgen HTTP API.
 *
 * Returns an unsubscribe function.
 */
export function startImageGenHandler(eventBus: EventBusProvider): () => void {
  const initial = getRuntimeImageGenConfig().pixelgenUrl;
  console.log(
    `[ImageGen] Handler started — pixelgen ${initial ? `at ${initial}` : "not configured"} (re-read per request)`
  );

  const unsub = eventBus.subscribe("imagegen:requests", (event: BusEvent) => {
    if (event.type !== "IMAGEGEN_REQUEST") return;

    const payload = event.payload as ImageGenPayload;
    if (!payload?.requestId || !payload?.prompt) {
      console.warn("[ImageGen] Invalid request payload, skipping");
      return;
    }

    // Process async — don't block the event bus
    processRequest(eventBus, payload).catch((err) => {
      console.error("[ImageGen] Unhandled error:", err);
    });
  });

  return unsub;
}
