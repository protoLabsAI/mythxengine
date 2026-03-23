/**
 * WebSocket Connection Types
 *
 * Role-based connection tracking for multiplayer game sessions.
 * Enables different event routing for GMs vs players.
 */

import type { WebSocket } from 'ws'

/**
 * Connection roles for WebSocket clients
 * - gm: Game Master - sees all events including GM-only
 * - player: Player - sees public events + their own private events
 * - shared: Default/spectator - sees only public events
 */
export type ConnectionRole = 'gm' | 'player' | 'shared'

/**
 * Player presence status
 */
export type PresenceStatus = 'online' | 'idle' | 'offline'

/**
 * Extended WebSocket interface with connection metadata
 */
export interface ExtendedWebSocket extends WebSocket {
  /** Connection is alive (for ping/pong heartbeat) */
  isAlive?: boolean
  /** Connection is a service (not a game client) */
  isService?: boolean
  /** Connection role for event routing */
  role?: ConnectionRole
  /** Actor ID (for player connections) */
  actorId?: string
  /** Session ID this connection belongs to */
  sessionId?: string
  /** Player ID for presence tracking */
  playerId?: string
  /** Display name for presence tracking */
  playerName?: string
  /** Timestamp of last activity (ms) for idle detection */
  lastActiveAt?: number
  /** Current presence status */
  status?: PresenceStatus
}

/**
 * Role-based connection tracking for a session
 * Replaces simple Set<WebSocket> with role-aware structure
 */
export interface SessionConnections {
  /** GM connections (typically just one, but supports multiple for co-GM) */
  gm: Set<ExtendedWebSocket>
  /** Player connections keyed by actorId */
  players: Map<string, ExtendedWebSocket>
  /** Shared/spectator connections (backwards compatible default) */
  shared: Set<ExtendedWebSocket>
}

/**
 * Create empty session connections structure
 */
export function createSessionConnections(): SessionConnections {
  return {
    gm: new Set(),
    players: new Map(),
    shared: new Set(),
  }
}

/**
 * Add a connection to the appropriate role bucket
 */
export function addConnection(
  connections: SessionConnections,
  ws: ExtendedWebSocket,
  role: ConnectionRole,
  actorId?: string
): void {
  switch (role) {
    case 'gm':
      connections.gm.add(ws)
      break
    case 'player':
      if (actorId) {
        // Check for existing connection and clean it up
        const existingWs = connections.players.get(actorId)
        if (existingWs && existingWs !== ws) {
          console.log(`[WebSocket] Replacing existing connection for actorId: ${actorId}`)
          
          // Remove event listeners (none tracked directly here, but close the socket)
          try {
            existingWs.close(1000, 'Replaced by new connection')
          } catch (error) {
            console.error('[WebSocket] Error closing old connection:', error)
            // Try terminate as fallback
            try {
              existingWs.terminate()
            } catch {
              // Ignore termination errors
            }
          }
        }
        
        connections.players.set(actorId, ws)
      } else {
        // Player without actorId falls back to shared
        console.warn(
          `[WebSocket] Player connection missing actorId (session: ${ws.sessionId ?? 'unknown'}), falling back to shared`
        )
        connections.shared.add(ws)
      }
      break
    case 'shared':
    default:
      connections.shared.add(ws)
      break
  }
}

/**
 * Remove a connection from all role buckets
 */
export function removeConnection(
  connections: SessionConnections,
  ws: ExtendedWebSocket
): void {
  connections.gm.delete(ws)
  connections.shared.delete(ws)
  // Remove from players by finding the matching WebSocket
  for (const [actorId, socket] of connections.players) {
    if (socket === ws) {
      connections.players.delete(actorId)
      break
    }
  }
}

/**
 * Check if session has any connections
 */
export function hasConnections(connections: SessionConnections): boolean {
  return (
    connections.gm.size > 0 ||
    connections.players.size > 0 ||
    connections.shared.size > 0
  )
}

/**
 * Get all connections for a session (for broadcast)
 */
export function getAllConnections(connections: SessionConnections): ExtendedWebSocket[] {
  return [
    ...connections.gm,
    ...connections.players.values(),
    ...connections.shared,
  ]
}

/**
 * Get connections that should receive an event based on target role
 *
 * @param connections - Session connections
 * @param targetRole - Who should receive this event:
 *   - 'gm': Only GM connections
 *   - 'player': Specific player (requires actorId) + GM
 *   - 'shared': All connections
 *   - undefined: All connections (broadcast)
 * @param actorId - For player-targeted events, the specific player
 */
export function getTargetConnections(
  connections: SessionConnections,
  targetRole?: ConnectionRole | 'all',
  actorId?: string
): ExtendedWebSocket[] {
  // Default to all connections (broadcast)
  if (!targetRole || targetRole === 'all') {
    return getAllConnections(connections)
  }

  switch (targetRole) {
    case 'gm':
      // GM-only events
      return [...connections.gm]

    case 'player': {
      // Player-specific events go to that player + GM
      const targets: ExtendedWebSocket[] = [...connections.gm]
      if (actorId) {
        const playerWs = connections.players.get(actorId)
        if (playerWs) {
          targets.push(playerWs)
        }
      }
      return targets
    }

    case 'shared':
      // Public events go to everyone
      return getAllConnections(connections)

    default:
      return getAllConnections(connections)
  }
}

/**
 * Parse role and actorId from WebSocket upgrade URL
 * URL format: /ws/game/:sessionId?role=gm|player|shared&actorId=xxx
 */
export function parseConnectionParams(url: string): {
  role: ConnectionRole
  actorId?: string
} {
  try {
    // Extract query string
    const queryStart = url.indexOf('?')
    if (queryStart === -1) {
      return { role: 'shared' }
    }

    const queryString = url.slice(queryStart + 1)
    const params = new URLSearchParams(queryString)

    const roleParam = params.get('role')
    const actorIdParam = params.get('actorId')
    
    // Normalize empty string to undefined
    const actorId = actorIdParam && actorIdParam.trim() !== '' ? actorIdParam : undefined

    // Validate role
    let role: ConnectionRole = 'shared'
    if (roleParam === 'gm' || roleParam === 'player' || roleParam === 'shared') {
      role = roleParam
    }

    return { role, actorId }
  } catch {
    return { role: 'shared' }
  }
}
