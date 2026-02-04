'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'

/**
 * Image generation progress state
 */
export interface ImageGenProgress {
  phase: 'idle' | 'queued' | 'loading' | 'generating' | 'refining' | 'uploading' | 'complete' | 'error'
  step: number
  totalSteps: number
  progress: number
  message: string
  eta?: number
}

/**
 * Image generation result
 */
export interface ImageGenResult {
  requestId: string
  imageUrl: string
  mediaId: string
  width: number
  height: number
  seed: number
  generationTimeMs: number
}

/**
 * Image generation error
 */
export interface ImageGenError {
  requestId: string
  error: string
  code: 'QUEUE_FULL' | 'INVALID_PARAMS' | 'GPU_ERROR' | 'TIMEOUT' | 'CANCELLED'
}

/**
 * LoRA configuration
 */
export interface LoraConfig {
  name: string
  weight: number
}

/**
 * Entity types that can have associated images
 */
export type ImageEntityType =
  | 'world'
  | 'archetype'
  | 'npc'
  | 'monster'
  | 'location'
  | 'item'
  | 'encounter'
  | 'faction'

/**
 * Image roles for different visual contexts
 */
export type ImageRole = 'portrait' | 'fullBody' | 'icon' | 'banner' | 'scene' | 'token'

/**
 * World pack entity context for image generation
 */
export interface EntityContext {
  /** World pack ID */
  worldPackId: string
  /** Type of entity */
  entityType: ImageEntityType
  /** Entity ID within the world pack */
  entityId: string
  /** Role/purpose of the image */
  imageRole: ImageRole
}

/**
 * Image generation request options
 */
export interface ImageGenOptions {
  mode?: 'txt2img' | 'img2img'
  prompt: string
  negativePrompt?: string
  width?: 512 | 768 | 1024
  height?: 512 | 768 | 1024
  steps?: number
  cfgScale?: number
  seed?: number
  quality?: 'fast' | 'standard' | 'highest'
  loras?: LoraConfig[]
  initImageUrl?: string
  strength?: number
  sessionId?: string
  characterId?: string
  /** World pack entity context (for entity-linked images) */
  entityContext?: EntityContext
}

/**
 * Connection state for the WebSocket
 */
type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error'

/**
 * Hook state
 */
interface UseImageGenState {
  progress: ImageGenProgress
  result: ImageGenResult | null
  error: ImageGenError | null
  isGenerating: boolean
  connectionState: ConnectionState
}

// Zod schemas for validating incoming WebSocket messages
const ImageGenProgressPayloadSchema = z.object({
  requestId: z.string(),
  phase: z.enum(['queued', 'loading', 'generating', 'refining', 'uploading', 'complete', 'error']),
  step: z.number(),
  totalSteps: z.number(),
  progress: z.number(),
  message: z.string().optional(),
  eta: z.number().optional(),
})

const ImageGenCompletePayloadSchema = z.object({
  requestId: z.string(),
  imageUrl: z.string(),
  mediaId: z.string(),
  width: z.number(),
  height: z.number(),
  seed: z.number(),
  generationTimeMs: z.number(),
})

const ImageGenErrorPayloadSchema = z.object({
  requestId: z.string(),
  error: z.string(),
  code: z.enum(['QUEUE_FULL', 'INVALID_PARAMS', 'GPU_ERROR', 'TIMEOUT', 'CANCELLED']),
})

const ImageGenMessageSchema = z.object({
  type: z.enum(['IMAGEGEN_PROGRESS', 'IMAGEGEN_COMPLETE', 'IMAGEGEN_ERROR']),
  payload: z.unknown(),
})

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
 *       quality: 'standard',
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
      phase: 'idle',
      step: 0,
      totalSteps: 30,
      progress: 0,
      message: 'Ready',
    },
    result: null,
    error: null,
    isGenerating: false,
    connectionState: 'disconnected',
  })

  const wsRef = useRef<WebSocket | null>(null)
  const currentRequestIdRef = useRef<string | null>(null)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const reconnectAttemptRef = useRef(0)
  const maxReconnectAttempts = 5
  const baseReconnectDelay = 1000

  // Calculate reconnect delay with exponential backoff
  const getReconnectDelay = () => {
    return Math.min(baseReconnectDelay * Math.pow(2, reconnectAttemptRef.current), 30000)
  }

  // Clear any pending reconnect timeout
  const clearReconnectTimeout = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }
  }, [])

  // Connect to WebSocket with reconnection support
  const connect = useCallback(() => {
    if (!sessionId) return

    // Clear any existing reconnect timeout
    clearReconnectTimeout()

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.host
    const url = `${protocol}//${host}/ws/game/${sessionId}`

    setState((prev) => ({ ...prev, connectionState: 'connecting' }))

    const ws = new WebSocket(url)
    wsRef.current = ws

    ws.onopen = () => {
      console.log('[useImageGen] WebSocket connected')
      reconnectAttemptRef.current = 0
      setState((prev) => ({ ...prev, connectionState: 'connected' }))
    }

    ws.onmessage = (event) => {
      try {
        const rawData = JSON.parse(event.data)

        // Validate the message structure
        const messageResult = ImageGenMessageSchema.safeParse(rawData)
        if (!messageResult.success) {
          // Not an imagegen message, ignore
          return
        }

        const data = messageResult.data
        const requestId = currentRequestIdRef.current

        // Only process events for our current request
        if (!requestId) return

        // Validate and check the payload based on message type
        switch (data.type) {
          case 'IMAGEGEN_PROGRESS': {
            const payloadResult = ImageGenProgressPayloadSchema.safeParse(data.payload)
            if (!payloadResult.success) {
              console.debug('[useImageGen] Invalid progress payload:', payloadResult.error.message)
              return
            }
            const payload = payloadResult.data
            if (payload.requestId !== requestId) return

            setState((prev) => ({
              ...prev,
              progress: {
                phase: payload.phase,
                step: payload.step,
                totalSteps: payload.totalSteps,
                progress: payload.progress,
                message: payload.message || '',
                eta: payload.eta,
              },
            }))
            break
          }

          case 'IMAGEGEN_COMPLETE': {
            const payloadResult = ImageGenCompletePayloadSchema.safeParse(data.payload)
            if (!payloadResult.success) {
              console.debug('[useImageGen] Invalid complete payload:', payloadResult.error.message)
              return
            }
            const payload = payloadResult.data
            if (payload.requestId !== requestId) return

            setState((prev) => ({
              ...prev,
              progress: {
                phase: 'complete',
                step: prev.progress.totalSteps,
                totalSteps: prev.progress.totalSteps,
                progress: 100,
                message: 'Complete',
              },
              result: {
                requestId: payload.requestId,
                imageUrl: payload.imageUrl,
                mediaId: payload.mediaId,
                width: payload.width,
                height: payload.height,
                seed: payload.seed,
                generationTimeMs: payload.generationTimeMs,
              },
              isGenerating: false,
            }))
            currentRequestIdRef.current = null
            break
          }

          case 'IMAGEGEN_ERROR': {
            const payloadResult = ImageGenErrorPayloadSchema.safeParse(data.payload)
            if (!payloadResult.success) {
              console.debug('[useImageGen] Invalid error payload:', payloadResult.error.message)
              return
            }
            const payload = payloadResult.data
            if (payload.requestId !== requestId) return

            setState((prev) => ({
              ...prev,
              progress: {
                phase: 'error',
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
            }))
            currentRequestIdRef.current = null
            break
          }
        }
      } catch (err) {
        console.error('[useImageGen] Failed to parse message:', err)
      }
    }

    ws.onerror = (event) => {
      console.error('[useImageGen] WebSocket error:', event)
      setState((prev) => ({ ...prev, connectionState: 'error' }))
    }

    ws.onclose = (event) => {
      console.log('[useImageGen] WebSocket closed:', event.code, event.reason)
      wsRef.current = null
      setState((prev) => ({ ...prev, connectionState: 'disconnected' }))

      // Attempt reconnection with exponential backoff
      if (reconnectAttemptRef.current < maxReconnectAttempts) {
        const delay = getReconnectDelay()
        console.log(`[useImageGen] Reconnecting in ${delay}ms (attempt ${reconnectAttemptRef.current + 1}/${maxReconnectAttempts})`)
        reconnectAttemptRef.current++
        reconnectTimeoutRef.current = setTimeout(connect, delay)
      } else {
        console.warn('[useImageGen] Max reconnect attempts reached')
      }
    }
  }, [sessionId, clearReconnectTimeout])

  // Connect on mount
  useEffect(() => {
    if (!sessionId) return

    connect()

    return () => {
      clearReconnectTimeout()
      reconnectAttemptRef.current = maxReconnectAttempts // Prevent reconnection on unmount
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
    }
  }, [sessionId, connect, clearReconnectTimeout])

  const generate = useCallback(
    (options: ImageGenOptions) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        console.error('[useImageGen] WebSocket not connected')
        setState((prev) => ({
          ...prev,
          error: {
            requestId: '',
            error: 'WebSocket not connected',
            code: 'TIMEOUT',
          },
        }))
        return null
      }

      // Generate request ID
      const requestId = crypto.randomUUID()
      currentRequestIdRef.current = requestId

      // Reset state
      setState((prev) => ({
        ...prev,
        progress: {
          phase: 'queued',
          step: 0,
          totalSteps: options.steps || 30,
          progress: 0,
          message: 'Sending request...',
        },
        result: null,
        error: null,
        isGenerating: true,
      }))

      // Send request
      const message = {
        type: 'IMAGEGEN_REQUEST',
        channel: 'imagegen:requests',
        payload: {
          requestId,
          mode: options.mode || 'txt2img',
          prompt: options.prompt,
          negativePrompt: options.negativePrompt,
          width: options.width || 1024,
          height: options.height || 1024,
          steps: options.steps || 30,
          cfgScale: options.cfgScale || 7.5,
          seed: options.seed,
          quality: options.quality || 'standard',
          loras: options.loras,
          initImageUrl: options.initImageUrl,
          strength: options.strength,
          sessionId: options.sessionId || sessionId,
          characterId: options.characterId,
          // World pack entity context
          worldPackId: options.entityContext?.worldPackId,
          entityType: options.entityContext?.entityType,
          entityId: options.entityContext?.entityId,
          imageRole: options.entityContext?.imageRole,
        },
      }

      wsRef.current.send(JSON.stringify(message))

      return requestId
    },
    [sessionId]
  )

  const cancel = useCallback(() => {
    const requestId = currentRequestIdRef.current
    if (!requestId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return
    }

    const message = {
      type: 'IMAGEGEN_CANCEL',
      channel: 'imagegen:requests',
      payload: { requestId },
    }

    wsRef.current.send(JSON.stringify(message))
  }, [])

  const reset = useCallback(() => {
    currentRequestIdRef.current = null
    setState((prev) => ({
      ...prev,
      progress: {
        phase: 'idle',
        step: 0,
        totalSteps: 30,
        progress: 0,
        message: 'Ready',
      },
      result: null,
      error: null,
      isGenerating: false,
    }))
  }, [])

  return {
    ...state,
    isConnected: state.connectionState === 'connected',
    generate,
    cancel,
    reset,
  }
}
