'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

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
}

/**
 * Hook state
 */
interface UseImageGenState {
  progress: ImageGenProgress
  result: ImageGenResult | null
  error: ImageGenError | null
  isGenerating: boolean
}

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
  })

  const wsRef = useRef<WebSocket | null>(null)
  const currentRequestIdRef = useRef<string | null>(null)

  // Connect to WebSocket
  useEffect(() => {
    if (!sessionId) return

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.host
    const url = `${protocol}//${host}/ws/game/${sessionId}`

    const ws = new WebSocket(url)
    wsRef.current = ws

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        const requestId = currentRequestIdRef.current

        // Only process events for our current request
        if (!requestId) return

        // Check if this event is for our request
        const payload = data.payload
        if (!payload?.requestId || payload.requestId !== requestId) return

        switch (data.type) {
          case 'IMAGEGEN_PROGRESS':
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

          case 'IMAGEGEN_COMPLETE':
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

          case 'IMAGEGEN_ERROR':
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
      } catch (err) {
        console.error('[useImageGen] Failed to parse message:', err)
      }
    }

    return () => {
      ws.close()
    }
  }, [sessionId])

  const generate = useCallback(
    (options: ImageGenOptions) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        console.error('[useImageGen] WebSocket not connected')
        return null
      }

      // Generate request ID
      const requestId = crypto.randomUUID()
      currentRequestIdRef.current = requestId

      // Reset state
      setState({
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
      })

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
    setState({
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
    })
  }, [])

  return {
    ...state,
    generate,
    cancel,
    reset,
  }
}
