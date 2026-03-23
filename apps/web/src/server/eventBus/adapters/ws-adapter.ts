/**
 * WebSocket Adapter
 *
 * Bridges the event bus to WebSocket clients.
 * Handles:
 * - Forwarding events to connected clients
 * - Role-based event filtering
 * - Connection lifecycle
 */

import type { EventBusProvider, BusEvent } from '../types'
import type { EventBusAdapter, AdapterContext } from './types'
import type {
  SessionConnections,
  ConnectionRole,
  ExtendedWebSocket,
} from '../../websocket/types'
import { getTargetConnections } from '../../websocket/types'

/**
 * Event visibility rules for role-based filtering
 * Determines which roles can see which event types
 */
interface EventVisibility {
  /** Event type or pattern */
  eventType: string
  /** Roles that can see this event (empty = all) */
  allowedRoles: ConnectionRole[]
  /** If true, also requires matching actorId for player events */
  requireActorMatch?: boolean
}

/**
 * Default visibility rules
 * GM sees everything, players see most things, shared sees public only
 */
const DEFAULT_VISIBILITY_RULES: EventVisibility[] = [
  // GM-only events
  { eventType: 'PIVOT_DETECTED', allowedRoles: ['gm'] },
  { eventType: 'AGENT_THINKING', allowedRoles: ['gm'] },
  { eventType: 'AGENT_ERROR', allowedRoles: ['gm'] },
  { eventType: 'SESSION_SAVED', allowedRoles: ['gm'] },

  // Player-specific events (player sees their own + GM sees all)
  { eventType: 'PRIVATE_MESSAGE', allowedRoles: ['gm', 'player'], requireActorMatch: true },
  { eventType: 'INVENTORY_UPDATE', allowedRoles: ['gm', 'player'], requireActorMatch: true },

  // Public events (everyone sees)
  // Not listed = public by default
]

export interface WebSocketAdapterConfig {
  /** Function to get session connections map */
  getSessionConnections: (sessionId: string) => SessionConnections | undefined
  /** Custom visibility rules (merged with defaults) */
  visibilityRules?: EventVisibility[]
  /**
   * Optional callback to retrieve the current full game snapshot for a session.
   * Used to send full state to reconnecting players. When not provided,
   * reconnecting clients will receive an empty STATE_SYNC acknowledgment.
   */
  getSnapshot?: (sessionId: string) => unknown | null
}

export function createWebSocketAdapter(config: WebSocketAdapterConfig): EventBusAdapter {
  const { getSessionConnections, visibilityRules = [], getSnapshot } = config
  const allRules = [...DEFAULT_VISIBILITY_RULES, ...visibilityRules]

  // Track subscriptions for cleanup
  const unsubscribers: Array<() => void> = []
  let isSetup = false

  /**
   * Check if a role can see an event based on visibility rules
   */
  function canRoleSeeEvent(
    event: BusEvent,
    role: ConnectionRole,
    actorId?: string
  ): boolean {
    // Find matching rule
    const rule = allRules.find(
      (r) =>
        r.eventType === event.type ||
        (r.eventType.endsWith('*') && event.type.startsWith(r.eventType.slice(0, -1)))
    )

    // No rule = public event, everyone can see
    if (!rule) {
      return true
    }

    // Empty allowedRoles = public event (no restrictions)
    if (rule.allowedRoles.length === 0) {
      return true
    }

    // Check role
    if (!rule.allowedRoles.includes(role)) {
      return false
    }

    // Check actor match for player-specific events
    if (rule.requireActorMatch && role === 'player') {
      // Event must have payload with actorId matching the connection
      const eventActorId =
        (event.payload as { actorId?: string })?.actorId ??
        (event.source as { actorId?: string })?.actorId

      // Fail closed: both must be defined and equal
      if (!actorId || !eventActorId) {
        return false
      }

      return eventActorId === actorId
    }

    return true
  }

  /**
   * Send event to appropriate WebSocket clients
   */
  function broadcastToSession(sessionId: string, event: BusEvent): void {
    const connections = getSessionConnections(sessionId)
    if (!connections) {
      return
    }

    // Get target role from event metadata if present
    const targetRole = (event as { targetRole?: ConnectionRole }).targetRole
    const targetActorId = 
      (event.payload as { actorId?: string })?.actorId ??
      (event.source as { actorId?: string })?.actorId

    // Get connections that should receive this event
    const targets = getTargetConnections(connections, targetRole, targetActorId)

    for (const ws of targets) {
      const extWs = ws as ExtendedWebSocket

      // Skip if WebSocket is not open
      if (ws.readyState !== 1 /* WebSocket.OPEN */) {
        continue
      }

      // Check visibility rules
      if (!canRoleSeeEvent(event, extWs.role ?? 'shared', extWs.actorId)) {
        continue
      }

      try {
        ws.send(JSON.stringify(event))
      } catch (error) {
        console.error('[WS-Adapter] Failed to send to client:', error)
      }
    }
  }

  return {
    name: 'websocket',

    setup(bus: EventBusProvider, _context: AdapterContext): void {
      if (isSetup) {
        console.warn('[WS-Adapter] Already set up')
        return
      }

      // Subscribe to all session events using pattern matching
      // The server will route these to the appropriate clients

      // State updates
      const unsubState = bus.psubscribe('session:*:state', (channel, event) => {
        const sessionId = channel.split(':')[1]
        broadcastToSession(sessionId, event)
      })
      unsubscribers.push(unsubState)

      // Chat messages
      const unsubChat = bus.psubscribe('session:*:chat', (channel, event) => {
        const sessionId = channel.split(':')[1]
        broadcastToSession(sessionId, event)
      })
      unsubscribers.push(unsubChat)

      // Agent events
      const unsubAgent = bus.psubscribe('session:*:agent', (channel, event) => {
        const sessionId = channel.split(':')[1]
        broadcastToSession(sessionId, event)
      })
      unsubscribers.push(unsubAgent)

      // World generation events
      const unsubWorldGen = bus.psubscribe('world:*:gen', (channel, event) => {
        const packId = channel.split(':')[1]
        // World gen events go to all connections watching that pack
        broadcastToSession(packId, event)
      })
      unsubscribers.push(unsubWorldGen)

      // Image generation progress
      const unsubImageGen = bus.psubscribe('imagegen:*:progress', (channel, event) => {
        // Extract session ID from event if present
        const sessionId =
          event.sessionId ||
          (event.payload as { sessionId?: string })?.sessionId

        if (sessionId) {
          broadcastToSession(sessionId, event)
        }
      })
      unsubscribers.push(unsubImageGen)

      // Connection events — send full state to reconnecting players so they
      // never see a stale or partial snapshot after a reconnect.
      const unsubConnection = bus.psubscribe('session:*:connection', (channel, event) => {
        if (event.type !== 'CLIENT_RECONNECTED') {
          return
        }

        const sessionId = channel.split(':')[1]
        if (!sessionId) {
          return
        }

        const payload = event.payload as { actorId?: string; role?: ConnectionRole }
        const reconnectActorId = payload?.actorId
        const reconnectRole = payload?.role

        // Build current full game snapshot for this session using injected callback
        if (!getSnapshot) {
          console.warn('[WS-Adapter] getSnapshot not configured — cannot send full state to reconnecting client')
          return
        }

        const snapshot = getSnapshot(sessionId)
        if (!snapshot) {
          console.warn('[WS-Adapter] Cannot send full state to reconnecting client — no snapshot for session', sessionId)
          return
        }

        // Build a STATE_SYNC event to send directly to the reconnecting client
        const stateSyncEvent: BusEvent<{ snapshot: typeof snapshot }> = {
          id: `state_sync_reconnect_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          type: 'STATE_SYNC',
          channel: `session:${sessionId}:state`,
          timestamp: Date.now(),
          source: { type: 'server' },
          sessionId,
          payload: { snapshot },
        }

        const connections = getSessionConnections(sessionId)
        if (!connections) {
          return
        }

        // Target the specific reconnecting connection
        let targetWs: ExtendedWebSocket | undefined

        if (reconnectRole === 'player' && reconnectActorId) {
          targetWs = connections.players.get(reconnectActorId)
        } else if (reconnectRole === 'gm') {
          // Send to all GM connections (typically one)
          for (const ws of connections.gm) {
            if (ws.readyState === 1 /* WebSocket.OPEN */) {
              try {
                ws.send(JSON.stringify(stateSyncEvent))
              } catch (err) {
                console.error('[WS-Adapter] Failed to send full state to reconnecting GM:', err)
              }
            }
          }
          console.log('[WS-Adapter] Sent full STATE_SYNC to reconnecting GM for session', sessionId)
          return
        }

        if (targetWs && targetWs.readyState === 1 /* WebSocket.OPEN */) {
          try {
            targetWs.send(JSON.stringify(stateSyncEvent))
            console.log('[WS-Adapter] Sent full STATE_SYNC to reconnecting player', reconnectActorId, 'for session', sessionId)
          } catch (err) {
            console.error('[WS-Adapter] Failed to send full state to reconnecting player:', err)
          }
        }
      })
      unsubscribers.push(unsubConnection)

      isSetup = true
      console.log('[WS-Adapter] Set up with', unsubscribers.length, 'channel subscriptions')
    },

    teardown(): void {
      for (const unsub of unsubscribers) {
        try {
          unsub()
        } catch {
          // Ignore errors during cleanup
        }
      }
      unsubscribers.length = 0
      isSetup = false
      console.log('[WS-Adapter] Torn down')
    },

    isHealthy(): boolean {
      return isSetup
    },
  }
}
