/**
 * Server-side imagegen handler — calls pixelgen HTTP API directly.
 *
 * Replaces the Python WebSocket bridge service. When the event bus receives
 * an IMAGEGEN_REQUEST from a game client, this handler:
 * 1. Calls pixelgen /generate with the prompt + params
 * 2. Uploads the resulting PNG to Payload CMS /api/media
 * 3. Publishes IMAGEGEN_COMPLETE (or ERROR) back to the event bus
 */

import { type EventBusProvider, type BusEvent } from "../eventBus";

const PIXELGEN_URL = process.env.PIXELGEN_URL || "http://localhost:7863";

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

    const response = await fetch(`${PIXELGEN_URL}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`pixelgen returned ${response.status}: ${text}`);
    }

    // 3. Extract metadata from headers
    const seed = parseInt(response.headers.get("X-Seed") || String(payload.seed || 0), 10);
    const generationTimeMs = parseInt(response.headers.get("X-Generation-Time-Ms") || "0", 10);

    // 4. Upload to Payload CMS /api/media
    publishProgress(
      eventBus,
      requestId,
      "uploading",
      payload.steps,
      payload.steps,
      90,
      "Uploading image..."
    );

    const imageBuffer = Buffer.from(await response.arrayBuffer());
    const filename = `gen_${requestId.slice(0, 8)}_${seed}.png`;

    const formData = new FormData();
    formData.append("file", new Blob([imageBuffer], { type: "image/png" }), filename);
    formData.append("alt", (payload.prompt || "").slice(0, 200));
    if (payload.sessionId) formData.append("sessionId", payload.sessionId);
    if (payload.worldPackId) formData.append("worldPackId", payload.worldPackId);
    if (payload.entityType) formData.append("entityType", payload.entityType);
    if (payload.entityId) formData.append("entityId", payload.entityId);
    if (payload.imageRole) formData.append("imageRole", payload.imageRole);

    const port = process.env.PORT || "3000";
    const uploadResponse = await fetch(`http://localhost:${port}/api/media`, {
      method: "POST",
      body: formData,
    });

    let imageUrl: string;
    let mediaId: string;

    if (uploadResponse.ok) {
      const uploadResult = await uploadResponse.json();
      const doc = uploadResult.doc || uploadResult;
      mediaId = String(doc.id || "");
      imageUrl = doc.url || (doc.filename ? `/media/${doc.filename}` : "");
    } else {
      // Upload failed — serve image as data URL fallback
      console.warn(`[ImageGen] Payload upload failed (${uploadResponse.status}), using data URL`);
      imageUrl = `data:image/png;base64,${imageBuffer.toString("base64")}`;
      mediaId = "";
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
  console.log(`[ImageGen] Handler started — pixelgen URL: ${PIXELGEN_URL}`);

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
