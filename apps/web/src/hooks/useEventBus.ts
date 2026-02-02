'use client'

import { useEffect, useState, useRef, useCallback } from 'react'

/**
 * World generation progress state
 */
export interface WorldGenProgress {
  phase: 'idle' | 'seed' | 'wave1' | 'wave2' | 'assembly' | 'complete' | 'error'
  progress: number
  message: string
  worldId?: string
  error?: string
}

/**
 * Session state update
 */
export interface SessionStateUpdate {
  session: {
    sessionId: string
    worldPackId?: string
    status: string
    seq: number
    state: unknown
    gameTime?: {
      day: number
      hour: number
      minute: number
    }
  }
}

/**
 * Chat message
 */
export interface ChatMessage {
  id: string
  sessionId: string
  actorId: string
  text: string
  type: 'roleplay' | 'narrative' | 'npc' | 'system' | 'ooc'
  timestamp: number
}

/**
 * Event bus event types
 */
export type EventBusEvent =
  | { type: 'WORLDGEN_PROGRESS'; payload: WorldGenProgress }
  | { type: 'STATE_UPDATE'; payload: SessionStateUpdate }
  | { type: 'CHAT_MESSAGE'; payload: ChatMessage }
  | { type: string; payload: unknown }

/**
 * WebSocket connection states
 */
export type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error'

/**
 * Hook options
 */
interface UseEventBusOptions {
  /** Auto-reconnect on disconnect */
  autoReconnect?: boolean
  /** Reconnect delay in ms */
  reconnectDelay?: number
  /** Max reconnect attempts */
  maxReconnectAttempts?: number
}

/**
 * Hook to connect to the event bus via WebSocket
 *
 * @param sessionId - Session ID to subscribe to
 * @param options - Connection options
 * @returns Event bus state and utilities
 */
export function useEventBus(sessionId: string, options: UseEventBusOptions = {}) {
  const { autoReconnect = true, reconnectDelay = 1000, maxReconnectAttempts = 5 } = options

  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected')
  const [worldGenProgress, setWorldGenProgress] = useState<WorldGenProgress>({
    phase: 'idle',
    progress: 0,
    message: 'Waiting to start...',
  })
  const [sessionState, setSessionState] = useState<SessionStateUpdate | null>(null)
  const [lastEvent, setLastEvent] = useState<EventBusEvent | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectAttempts = useRef(0)
  const reconnectTimer = useRef<NodeJS.Timeout | null>(null)

  // Event handlers that can be overridden
  const eventHandlersRef = useRef<{
    onWorldGenProgress?: (progress: WorldGenProgress) => void
    onStateUpdate?: (state: SessionStateUpdate) => void
    onChatMessage?: (message: ChatMessage) => void
    onEvent?: (event: EventBusEvent) => void
  }>({})

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return
    }

    // Determine WebSocket URL
    const protocol = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = typeof window !== 'undefined' ? window.location.host : 'localhost:3000'
    const url = `${protocol}//${host}/ws/game/${sessionId}`

    console.log('[useEventBus] Connecting to:', url)
    setConnectionState('connecting')

    const ws = new WebSocket(url)
    wsRef.current = ws

    ws.onopen = () => {
      console.log('[useEventBus] Connected')
      setConnectionState('connected')
      reconnectAttempts.current = 0
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as EventBusEvent
        setLastEvent(data)

        // Call global event handler
        eventHandlersRef.current.onEvent?.(data)

        // Handle specific event types
        switch (data.type) {
          case 'WORLDGEN_PROGRESS': {
            // Safely extract and validate payload
            const payload = data.payload as WorldGenProgress | undefined
            if (payload && typeof payload === 'object') {
              // Ensure required fields have defaults
              const safePayload: WorldGenProgress = {
                phase: payload.phase ?? 'idle',
                progress: typeof payload.progress === 'number' ? payload.progress : 0,
                message: payload.message ?? '',
                worldId: payload.worldId,
                error: payload.error,
              }
              setWorldGenProgress(safePayload)
              eventHandlersRef.current.onWorldGenProgress?.(safePayload)
            }
            break
          }

          case 'STATE_UPDATE':
            if (data.payload) {
              setSessionState(data.payload as SessionStateUpdate)
              eventHandlersRef.current.onStateUpdate?.(data.payload as SessionStateUpdate)
            }
            break

          case 'CHAT_MESSAGE':
            if (data.payload) {
              eventHandlersRef.current.onChatMessage?.(data.payload as ChatMessage)
            }
            break
        }
      } catch (err) {
        console.error('[useEventBus] Failed to parse message:', err)
      }
    }

    ws.onclose = (event) => {
      console.log('[useEventBus] Disconnected:', event.code, event.reason)
      setConnectionState('disconnected')
      wsRef.current = null

      // Auto-reconnect logic
      if (autoReconnect && reconnectAttempts.current < maxReconnectAttempts) {
        const delay = reconnectDelay * Math.pow(2, reconnectAttempts.current) // Exponential backoff
        console.log(`[useEventBus] Reconnecting in ${delay}ms (attempt ${reconnectAttempts.current + 1})`)

        reconnectTimer.current = setTimeout(() => {
          reconnectAttempts.current++
          connect()
        }, delay)
      }
    }

    ws.onerror = (error) => {
      console.error('[useEventBus] Error:', error)
      setConnectionState('error')
    }
  }, [sessionId, autoReconnect, reconnectDelay, maxReconnectAttempts])

  const disconnect = useCallback(() => {
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current)
      reconnectTimer.current = null
    }
    reconnectAttempts.current = maxReconnectAttempts // Prevent auto-reconnect
    wsRef.current?.close()
  }, [maxReconnectAttempts])

  // Send a message through the WebSocket
  const send = useCallback((message: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message))
    } else {
      console.warn('[useEventBus] Cannot send - not connected')
    }
  }, [])

  // Set event handlers
  const setEventHandlers = useCallback(
    (handlers: typeof eventHandlersRef.current) => {
      eventHandlersRef.current = { ...eventHandlersRef.current, ...handlers }
    },
    []
  )

  // Connect on mount (only if sessionId is not empty)
  useEffect(() => {
    if (!sessionId) {
      // Don't connect with empty sessionId
      return
    }
    connect()
    return () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current)
      }
      wsRef.current?.close()
    }
  }, [connect, sessionId])

  return {
    // Connection state
    connectionState,
    isConnected: connectionState === 'connected',

    // World generation
    worldGenProgress,

    // Session state
    sessionState,

    // Last received event
    lastEvent,

    // Actions
    connect,
    disconnect,
    send,
    setEventHandlers,
  }
}

/**
 * Convenience hook for world generation progress only
 */
export function useWorldGenProgress(packId: string) {
  const { worldGenProgress, isConnected, connectionState } = useEventBus(packId)
  return { progress: worldGenProgress, isConnected, connectionState }
}
