"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalStorage } from "@uidotdev/usehooks";
import { z } from "zod";
import { generateUUID } from "@/lib/utils";
import type { ImageGenerationProvenance } from "@mythxengine/types";

/**
 * Image generation progress state
 */
export interface ImageGenProgress {
  phase:
    | "idle"
    | "queued"
    | "loading"
    | "generating"
    | "refining"
    | "uploading"
    | "complete"
    | "error";
  step: number;
  totalSteps: number;
  progress: number;
  message: string;
  eta?: number;
}

/**
 * Image generation result
 */
export interface ImageGenResult {
  requestId: string;
  imageUrl: string;
  mediaId: string;
  width: number;
  height: number;
  seed: number | null;
  requestedSeed?: number | null;
  generationTimeMs: number;
  provenance?: ImageGenerationProvenance;
}

/**
 * Image generation error
 */
export interface ImageGenError {
  requestId: string;
  error: string;
  code: "INVALID_PARAMS" | "GPU_ERROR" | "TIMEOUT" | "CANCELLED" | "STORAGE_ERROR";
}

/**
 * Entity types that can have associated images
 */
export type ImageEntityType =
  | "world"
  | "archetype"
  | "npc"
  | "monster"
  | "location"
  | "item"
  | "encounter"
  | "faction";

/**
 * Image roles for different visual contexts
 */
export type ImageRole = "portrait" | "fullBody" | "icon" | "banner" | "scene" | "token";

/**
 * World pack entity context for image generation
 */
export interface EntityContext {
  /** World pack ID */
  worldPackId: string;
  /** Type of entity */
  entityType: ImageEntityType;
  /** Entity ID within the world pack */
  entityId: string;
  /** Role/purpose of the image */
  imageRole: ImageRole;
}

/**
 * Image generation request options
 */
export interface ImageGenOptions {
  mode?: "txt2img" | "img2img";
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfgScale?: number;
  seed?: number;
  initImageUrl?: string;
  strength?: number;
  sessionId?: string;
  characterId?: string;
  /** World pack entity context (for entity-linked images) */
  entityContext?: EntityContext;
  /** Run pixel art cleanup post-processing */
  pixelCleanup?: boolean;
  /** Reduce palette using elbow method */
  reducePalette?: boolean;
  /** Max colors to evaluate for palette reduction (4-128) */
  maxColors?: number;
  /** Upscale factor after pixel cleanup (1-8, nearest neighbor) */
  pixelUpscale?: number;
}

/**
 * Connection state for the WebSocket
 */
type ConnectionState = "connecting" | "connected" | "disconnected" | "error";

/**
 * Hook state
 */
interface UseImageGenState {
  progress: ImageGenProgress;
  result: ImageGenResult | null;
  error: ImageGenError | null;
  isGenerating: boolean;
  connectionState: ConnectionState;
}

// Zod schemas for validating incoming WebSocket messages
const ImageGenProgressPayloadSchema = z.object({
  requestId: z.string(),
  phase: z.enum(["queued", "loading", "generating", "refining", "uploading", "complete", "error"]),
  step: z.number(),
  totalSteps: z.number(),
  progress: z.number(),
  message: z.string().optional(),
  eta: z.number().optional(),
});

const ImageDimensionsPayloadSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

const ImageGenerationProvenancePayloadSchema = z.object({
  provider: z.enum(["pixelgen", "images-api"]),
  model: z.string().nullable(),
  prompt: z.string(),
  requestedSeed: z.number().int().nullable(),
  seed: z.number().int().nullable(),
  requestedDimensions: ImageDimensionsPayloadSchema,
  outputDimensions: ImageDimensionsPayloadSchema,
  controls: z
    .object({
      negativePrompt: z.string().optional(),
      steps: z.number().int().positive().optional(),
      cfgScale: z.number().nonnegative().optional(),
      pixelCleanup: z.boolean().optional(),
      reducePalette: z.boolean().optional(),
      maxColors: z.number().int().positive().optional(),
      pixelUpscale: z.number().int().positive().optional(),
      pixelScale: z.number().int().positive().optional(),
      strength: z.number().min(0).max(1).optional(),
    })
    .strict(),
  providerMetadata: z
    .object({
      nativeDimensions: ImageDimensionsPayloadSchema.optional(),
      paletteColors: z.number().int().nonnegative().optional(),
      cleanupTimeMs: z.number().nonnegative().optional(),
      generationTimeMs: z.number().nonnegative().optional(),
      providerCreatedAt: z.number().int().nonnegative().optional(),
    })
    .optional(),
}) satisfies z.ZodType<ImageGenerationProvenance>;

const ImageGenCompletePayloadSchema = z.object({
  requestId: z.string(),
  imageUrl: z.string(),
  mediaId: z.string(),
  width: z.number(),
  height: z.number(),
  seed: z.number().nullable(),
  requestedSeed: z.number().nullable().optional(),
  generationTimeMs: z.number(),
  provenance: ImageGenerationProvenancePayloadSchema.optional(),
});

const ImageGenErrorPayloadSchema = z.object({
  requestId: z.string(),
  error: z.string(),
  code: z.enum(["INVALID_PARAMS", "GPU_ERROR", "TIMEOUT", "CANCELLED", "STORAGE_ERROR"]),
});

const ImageGenMessageSchema = z.object({
  type: z.enum(["IMAGEGEN_PROGRESS", "IMAGEGEN_COMPLETE", "IMAGEGEN_ERROR"]),
  payload: z.unknown(),
});

/**
 * Pending request stored in localStorage for reconnection
 */
interface PendingRequest {
  requestId: string;
  sessionId: string;
  startedAt: number;
  totalSteps: number;
}

const PENDING_REQUEST_TIMEOUT = 5 * 60 * 1000; // 5 minutes max generation time
const STATUS_RESPONSE_GRACE = 5 * 1000;
const CLIENT_REQUEST_DEADLINE = 2 * 60 * 1000 + STATUS_RESPONSE_GRACE;

/**
 * Hook to request image generation and track progress
 *
 * @param sessionId - Session ID for WebSocket connection
 * @returns Image generation state and controls
 *
 * @example
 * ```tsx
 * function CharacterPortrait({ sessionId }: { sessionId: string }) {
 *   const { progress, result, error, isGenerating, generate, cancel } = useImageGen(sessionId)
 *
 *   const handleGenerate = () => {
 *     generate({
 *       prompt: 'A fantasy warrior in shining armor',
 *     })
 *   }
 *
 *   return (
 *     <div>
 *       {isGenerating && <ProgressBar value={progress.progress} />}
 *       {result && <img src={result.imageUrl} alt="Generated portrait" />}
 *       {error && <div className="error">{error.error}</div>}
 *       <button onClick={handleGenerate} disabled={isGenerating}>
 *         Generate Portrait
 *       </button>
 *       {isGenerating && <button onClick={cancel}>Cancel</button>}
 *     </div>
 *   )
 * }
 * ```
 */
export function useImageGen(sessionId: string) {
  const [state, setState] = useState<UseImageGenState>({
    progress: {
      phase: "idle",
      step: 0,
      totalSteps: 4, // Lightning default
      progress: 0,
      message: "Ready",
    },
    result: null,
    error: null,
    isGenerating: false,
    connectionState: "disconnected",
  });

  // Persist pending request in localStorage for reconnection after page refresh
  // We only use the setter (via ref) - reading is done directly from localStorage on mount
  const [_pendingRequest, setPendingRequest] = useLocalStorage<PendingRequest | null>(
    "imagegen-pending-request",
    null
  );
  // Keep a ref to the setter so we can call it from callbacks without re-creating them
  const setPendingRequestRef = useRef(setPendingRequest);
  setPendingRequestRef.current = setPendingRequest;

  const wsRef = useRef<WebSocket | null>(null);
  const currentRequestIdRef = useRef<string | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const requestTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const statusTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const cancelRequestedRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const hasRestoredPendingRef = useRef(false); // Track if we've already restored pending request
  const maxReconnectAttempts = 5;
  const baseReconnectDelay = 1000;

  // Calculate reconnect delay with exponential backoff
  const getReconnectDelay = () => {
    return Math.min(baseReconnectDelay * Math.pow(2, reconnectAttemptRef.current), 30000);
  };

  // Clear any pending reconnect timeout
  const clearReconnectTimeout = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
  }, []);

  const clearRequestTimeouts = useCallback(() => {
    if (requestTimeoutRef.current) clearTimeout(requestTimeoutRef.current);
    if (statusTimeoutRef.current) clearTimeout(statusTimeoutRef.current);
    requestTimeoutRef.current = null;
    statusTimeoutRef.current = null;
  }, []);

  const failLostRequest = useCallback((requestId: string) => {
    if (currentRequestIdRef.current !== requestId) return;
    currentRequestIdRef.current = null;
    cancelRequestedRef.current = false;
    setPendingRequestRef.current(null);
    setState((prev) => ({
      ...prev,
      progress: {
        phase: "error",
        step: 0,
        totalSteps: prev.progress.totalSteps,
        progress: 0,
        message: "Image generation timed out; retry the request",
      },
      error: {
        requestId,
        error: "Image generation timed out; retry the request",
        code: "TIMEOUT",
      },
      isGenerating: false,
    }));
  }, []);

  const requestStatus = useCallback((requestId: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(
      JSON.stringify({
        type: "IMAGEGEN_STATUS",
        channel: "imagegen:requests",
        payload: { requestId },
      })
    );
    return true;
  }, []);

  const scheduleRequestTimeout = useCallback(
    (requestId: string, startedAt: number) => {
      clearRequestTimeouts();
      const delay = Math.max(
        0,
        Math.min(startedAt + PENDING_REQUEST_TIMEOUT, startedAt + CLIENT_REQUEST_DEADLINE) -
          Date.now()
      );
      requestTimeoutRef.current = setTimeout(() => {
        if (currentRequestIdRef.current !== requestId) return;
        if (!requestStatus(requestId)) {
          failLostRequest(requestId);
          return;
        }
        setState((prev) => ({
          ...prev,
          progress: { ...prev.progress, message: "Checking generation status..." },
        }));
        statusTimeoutRef.current = setTimeout(
          () => failLostRequest(requestId),
          STATUS_RESPONSE_GRACE
        );
      }, delay);
    },
    [clearRequestTimeouts, failLostRequest, requestStatus]
  );

  // Connect to WebSocket with reconnection support
  const connect = useCallback(() => {
    if (!sessionId) return;

    // Clear any existing reconnect timeout
    clearReconnectTimeout();

    // Close any existing WebSocket before creating a new one
    if (wsRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      oldWs.close(1000, "Reconnecting");
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.host;
    const url = `${protocol}//${host}/ws/game/${sessionId}`;

    setState((prev) => ({ ...prev, connectionState: "connecting" }));

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      // Check if this WebSocket is still the current one (handles race conditions)
      if (wsRef.current !== ws) {
        ws.close(1000, "Stale connection");
        return;
      }
      reconnectAttemptRef.current = 0;
      setState((prev) => ({ ...prev, connectionState: "connected" }));
      const requestId = currentRequestIdRef.current;
      if (requestId) {
        if (cancelRequestedRef.current) {
          ws.send(
            JSON.stringify({
              type: "IMAGEGEN_CANCEL",
              channel: "imagegen:requests",
              payload: { requestId },
            })
          );
        } else {
          requestStatus(requestId);
        }
      }
    };

    ws.onmessage = (event) => {
      try {
        const rawData = JSON.parse(event.data);

        // Validate the message structure
        const messageResult = ImageGenMessageSchema.safeParse(rawData);
        if (!messageResult.success) {
          // Not an imagegen message, ignore
          return;
        }

        const data = messageResult.data;
        const requestId = currentRequestIdRef.current;

        // Only process events for our current request
        if (!requestId) return;

        // Validate and check the payload based on message type
        switch (data.type) {
          case "IMAGEGEN_PROGRESS": {
            const payloadResult = ImageGenProgressPayloadSchema.safeParse(data.payload);
            if (!payloadResult.success) {
              console.debug("[useImageGen] Invalid progress payload:", payloadResult.error.message);
              return;
            }
            const payload = payloadResult.data;
            if (payload.requestId !== requestId) return;

            setState((prev) => ({
              ...prev,
              progress: {
                phase: payload.phase,
                step: payload.step,
                totalSteps: payload.totalSteps,
                progress: payload.progress,
                message: payload.message || "",
                eta: payload.eta,
              },
            }));
            break;
          }

          case "IMAGEGEN_COMPLETE": {
            const payloadResult = ImageGenCompletePayloadSchema.safeParse(data.payload);
            if (!payloadResult.success) {
              console.debug("[useImageGen] Invalid complete payload:", payloadResult.error.message);
              return;
            }
            const payload = payloadResult.data;
            if (payload.requestId !== requestId) return;

            setState((prev) => ({
              ...prev,
              progress: {
                phase: "complete",
                step: prev.progress.totalSteps,
                totalSteps: prev.progress.totalSteps,
                progress: 100,
                message: "Complete",
              },
              result: {
                requestId: payload.requestId,
                imageUrl: payload.imageUrl,
                mediaId: payload.mediaId,
                width: payload.width,
                height: payload.height,
                seed: payload.seed,
                requestedSeed: payload.requestedSeed,
                generationTimeMs: payload.generationTimeMs,
                provenance: payload.provenance,
              },
              isGenerating: false,
            }));
            currentRequestIdRef.current = null;
            cancelRequestedRef.current = false;
            setPendingRequestRef.current(null);
            clearRequestTimeouts();
            break;
          }

          case "IMAGEGEN_ERROR": {
            const payloadResult = ImageGenErrorPayloadSchema.safeParse(data.payload);
            if (!payloadResult.success) {
              console.debug("[useImageGen] Invalid error payload:", payloadResult.error.message);
              return;
            }
            const payload = payloadResult.data;
            if (payload.requestId !== requestId) return;

            setState((prev) => ({
              ...prev,
              progress: {
                phase: "error",
                step: 0,
                totalSteps: prev.progress.totalSteps,
                progress: 0,
                message: payload.error,
              },
              error: {
                requestId: payload.requestId,
                error: payload.error,
                code: payload.code,
              },
              isGenerating: false,
            }));
            currentRequestIdRef.current = null;
            cancelRequestedRef.current = false;
            setPendingRequestRef.current(null);
            clearRequestTimeouts();
            break;
          }
        }
      } catch (err) {
        console.error("[useImageGen] Failed to parse message:", err);
      }
    };

    ws.onerror = () => {
      // Only log if this is still the current WebSocket
      if (wsRef.current === ws) {
        console.debug("[useImageGen] WebSocket error event (will attempt reconnect)");
      }
    };

    ws.onclose = (event) => {
      // Only process close if this is still the current WebSocket
      if (wsRef.current !== ws) {
        return;
      }

      wsRef.current = null;

      // Code 1000 = normal closure, 1001 = going away (page unload)
      const isNormalClose = event.code === 1000 || event.code === 1001;

      if (isNormalClose) {
        console.log("[useImageGen] WebSocket closed normally");
        setState((prev) => ({ ...prev, connectionState: "disconnected" }));
        return;
      }

      // Abnormal closure - attempt reconnection with exponential backoff
      if (reconnectAttemptRef.current < maxReconnectAttempts) {
        const delay = getReconnectDelay();
        const attempt = reconnectAttemptRef.current + 1;
        console.log(
          `[useImageGen] Connection lost (code=${event.code}), reconnecting in ${delay}ms (${attempt}/${maxReconnectAttempts})`
        );
        reconnectAttemptRef.current++;

        // Stay in 'connecting' state during reconnection attempts
        setState((prev) => ({ ...prev, connectionState: "connecting" }));
        reconnectTimeoutRef.current = setTimeout(connect, delay);
      } else {
        // Max attempts reached - now set error state
        console.warn("[useImageGen] Max reconnect attempts reached, giving up");
        setState((prev) => ({ ...prev, connectionState: "error" }));
      }
    };
  }, [sessionId, clearReconnectTimeout, clearRequestTimeouts, requestStatus]);

  // Connect on mount and restore pending request if any
  useEffect(() => {
    if (!sessionId) return;

    // Reset reconnect counter on fresh mount
    reconnectAttemptRef.current = 0;

    // Only restore pending request once on mount
    if (!hasRestoredPendingRef.current) {
      hasRestoredPendingRef.current = true;

      // Read directly from localStorage to avoid timing issues with useLocalStorage hook
      let storedPending: PendingRequest | null = null;
      try {
        const stored = localStorage.getItem("imagegen-pending-request");
        if (stored) {
          storedPending = JSON.parse(stored);
        }
      } catch {
        // Ignore parse errors
      }

      // Validate it's for this session and not expired
      const isValidPending =
        storedPending &&
        storedPending.sessionId === sessionId &&
        Date.now() - storedPending.startedAt < PENDING_REQUEST_TIMEOUT;

      if (isValidPending && storedPending) {
        console.log("[useImageGen] Restoring pending request:", storedPending.requestId);
        currentRequestIdRef.current = storedPending.requestId;
        setState((prev) => ({
          ...prev,
          progress: {
            phase: "generating",
            step: 0,
            totalSteps: storedPending.totalSteps,
            progress: 0,
            message: "Reconnecting to generation...",
          },
          isGenerating: true,
        }));
        scheduleRequestTimeout(storedPending.requestId, storedPending.startedAt);
      } else if (storedPending) {
        // Clear expired or wrong-session pending request
        setPendingRequestRef.current(null);
      }
    }

    connect();

    return () => {
      clearReconnectTimeout();
      clearRequestTimeouts();
      // Close the current WebSocket if it exists and is open
      const ws = wsRef.current;
      if (ws) {
        wsRef.current = null;
        // Only close if connection is open or connecting
        // CONNECTING = 0, OPEN = 1, CLOSING = 2, CLOSED = 3
        if (ws.readyState === WebSocket.OPEN) {
          ws.close(1000, "Component unmounting");
        } else if (ws.readyState === WebSocket.CONNECTING) {
          // For connecting sockets, just let them fail naturally
          // The onclose handler will see wsRef.current is null and ignore it
        }
      }
    };
  }, [sessionId, connect, clearReconnectTimeout, clearRequestTimeouts, scheduleRequestTimeout]);

  const generate = useCallback(
    (options: ImageGenOptions) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        console.error("[useImageGen] WebSocket not connected");
        setState((prev) => ({
          ...prev,
          error: {
            requestId: "",
            error: "WebSocket not connected",
            code: "TIMEOUT",
          },
        }));
        return null;
      }
      if (currentRequestIdRef.current) return null;

      // Generate request ID
      const requestId = generateUUID();
      currentRequestIdRef.current = requestId;
      cancelRequestedRef.current = false;

      // Save pending request for reconnection
      const totalSteps = options.steps || 4; // Lightning default
      const startedAt = Date.now();
      setPendingRequestRef.current({
        requestId,
        sessionId,
        startedAt,
        totalSteps,
      });
      scheduleRequestTimeout(requestId, startedAt);

      // Reset state
      setState((prev) => ({
        ...prev,
        progress: {
          phase: "queued",
          step: 0,
          totalSteps: options.steps || 4, // Lightning default
          progress: 0,
          message: "Sending request...",
        },
        result: null,
        error: null,
        isGenerating: true,
      }));

      // Send request
      const message = {
        type: "IMAGEGEN_REQUEST",
        channel: "imagegen:requests",
        payload: {
          requestId,
          mode: options.mode || "txt2img",
          prompt: options.prompt,
          negativePrompt: options.negativePrompt,
          width: options.width || 1024,
          height: options.height || 1024,
          steps: options.steps || 4, // Lightning default
          cfgScale: options.cfgScale || 1.5, // Lightning default
          seed: options.seed,
          initImageUrl: options.initImageUrl,
          strength: options.strength,
          sessionId: options.sessionId || sessionId,
          characterId: options.characterId,
          // World pack entity context
          worldPackId: options.entityContext?.worldPackId,
          entityType: options.entityContext?.entityType,
          entityId: options.entityContext?.entityId,
          imageRole: options.entityContext?.imageRole,
          // Pixel art post-processing
          pixelCleanup: options.pixelCleanup,
          reducePalette: options.reducePalette,
          maxColors: options.maxColors,
          pixelUpscale: options.pixelUpscale,
        },
      };

      wsRef.current.send(JSON.stringify(message));

      return requestId;
    },
    [sessionId, scheduleRequestTimeout]
  );

  const cancel = useCallback(() => {
    const requestId = currentRequestIdRef.current;
    if (!requestId) return;
    cancelRequestedRef.current = true;

    const message = {
      type: "IMAGEGEN_CANCEL",
      channel: "imagegen:requests",
      payload: { requestId },
    };

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    }
    setState((prev) => ({
      ...prev,
      progress: { ...prev.progress, message: "Cancelling..." },
    }));
  }, []);

  const reset = useCallback(() => {
    currentRequestIdRef.current = null;
    cancelRequestedRef.current = false;
    setPendingRequestRef.current(null);
    clearRequestTimeouts();
    setState((prev) => ({
      ...prev,
      progress: {
        phase: "idle",
        step: 0,
        totalSteps: 4, // Lightning default
        progress: 0,
        message: "Ready",
      },
      result: null,
      error: null,
      isGenerating: false,
    }));
  }, [clearRequestTimeouts]);

  return {
    ...state,
    isConnected: state.connectionState === "connected",
    generate,
    cancel,
    reset,
  };
}
