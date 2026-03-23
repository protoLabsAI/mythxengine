/**
 * Player Presence Manager
 *
 * Tracks connected players per session and broadcasts presence events
 * on the session:*:connection channel.
 *
 * Events emitted:
 *   - player_joined  — new player connected (not a reconnect)
 *   - player_left    — player disconnected
 *   - player_idle    — player has been inactive for IDLE_TIMEOUT_MS
 *
 * Idle detection: after 2 minutes (120 000 ms) of no activity the player
 * is marked idle and a player_idle event is broadcast.
 *
 * Reconnection handling: if a player reconnects within the same session
 * (matching sessionId + playerId) no duplicate player_joined event is fired.
 */

import { getEventBus, Channels, createEvent } from '../eventBus'
import type { PresenceStatus } from '../websocket/types'

/** Idle threshold in milliseconds (2 minutes) */
const IDLE_TIMEOUT_MS = 120_000

/** How often to check for idle players (every 30 seconds) */
const IDLE_CHECK_INTERVAL_MS = 30_000

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

export interface PlayerPresence {
  playerId: string
  playerName: string
  sessionId: string
  status: PresenceStatus
  lastActiveAt: number
  /** Whether a player_joined event has already been broadcast for this player */
  joinedBroadcast: boolean
}

/** sessionId -> playerId -> PlayerPresence */
const presenceMap = new Map<string, Map<string, PlayerPresence>>()

let idleCheckTimer: ReturnType<typeof setInterval> | null = null

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function getOrCreateSession(sessionId: string): Map<string, PlayerPresence> {
  let session = presenceMap.get(sessionId)
  if (!session) {
    session = new Map()
    presenceMap.set(sessionId, session)
  }
  return session
}

function broadcastPresenceEvent(
  eventType: 'player_joined' | 'player_left' | 'player_idle',
  presence: PlayerPresence
): void {
  const eventBus = getEventBus()
  const channel = Channels.connection(presence.sessionId)

  eventBus.publish(
    channel,
    createEvent(
      eventType,
      channel,
      {
        playerId: presence.playerId,
        playerName: presence.playerName,
        status: presence.status,
        lastActiveAt: presence.lastActiveAt,
      },
      { type: 'server' },
      presence.sessionId
    )
  )
}

function checkIdlePlayers(): void {
  const now = Date.now()

  for (const [, players] of presenceMap) {
    for (const [, presence] of players) {
      if (presence.status !== 'online') continue

      if (now - presence.lastActiveAt >= IDLE_TIMEOUT_MS) {
        presence.status = 'idle'
        broadcastPresenceEvent('player_idle', presence)
        console.log(
          `[Presence] Player "${presence.playerName}" (${presence.playerId}) marked idle in session ${presence.sessionId}`
        )
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Record a player connection. Broadcasts player_joined unless the player
 * was already tracked (reconnect within the same session).
 */
export function recordPlayerJoined(
  sessionId: string,
  playerId: string,
  playerName: string
): void {
  const session = getOrCreateSession(sessionId)
  const existing = session.get(playerId)

  if (existing) {
    // Reconnect — restore online status without duplicate join event
    existing.status = 'online'
    existing.lastActiveAt = Date.now()
    existing.playerName = playerName
    console.log(
      `[Presence] Player "${playerName}" (${playerId}) reconnected to session ${sessionId}`
    )
    return
  }

  const presence: PlayerPresence = {
    playerId,
    playerName,
    sessionId,
    status: 'online',
    lastActiveAt: Date.now(),
    joinedBroadcast: true,
  }

  session.set(playerId, presence)
  broadcastPresenceEvent('player_joined', presence)

  console.log(
    `[Presence] Player "${playerName}" (${playerId}) joined session ${sessionId}`
  )
}

/**
 * Record a player disconnection. Broadcasts player_left and removes the
 * player from the in-memory presence map.
 */
export function recordPlayerLeft(sessionId: string, playerId: string): void {
  const session = presenceMap.get(sessionId)
  if (!session) return

  const presence = session.get(playerId)
  if (!presence) return

  presence.status = 'offline'
  broadcastPresenceEvent('player_left', presence)

  session.delete(playerId)

  if (session.size === 0) {
    presenceMap.delete(sessionId)
  }

  console.log(
    `[Presence] Player "${presence.playerName}" (${playerId}) left session ${sessionId}`
  )
}

/**
 * Update last-active timestamp for a player, resetting idle state if needed.
 * Call this whenever the player sends any action.
 */
export function recordPlayerActivity(sessionId: string, playerId: string): void {
  const session = presenceMap.get(sessionId)
  if (!session) return

  const presence = session.get(playerId)
  if (!presence) return

  const wasIdle = presence.status === 'idle'
  presence.lastActiveAt = Date.now()
  presence.status = 'online'

  if (wasIdle) {
    // Re-broadcast online via player_joined so clients update their UI
    broadcastPresenceEvent('player_joined', presence)
  }
}

/**
 * Get a snapshot of all online/idle players in a session.
 * Returns undefined if the session has no tracked players.
 */
export function getSessionPresence(
  sessionId: string
): PlayerPresence[] | undefined {
  const session = presenceMap.get(sessionId)
  if (!session || session.size === 0) return undefined
  return [...session.values()]
}

/**
 * Start the idle detection timer. Safe to call multiple times — starts once.
 */
export function startPresenceManager(): void {
  if (idleCheckTimer !== null) return

  idleCheckTimer = setInterval(checkIdlePlayers, IDLE_CHECK_INTERVAL_MS)
  console.log('[Presence] Manager started — idle check every', IDLE_CHECK_INTERVAL_MS / 1000, 'seconds')
}

/**
 * Stop the idle detection timer and clear all presence state.
 */
export function stopPresenceManager(): void {
  if (idleCheckTimer !== null) {
    clearInterval(idleCheckTimer)
    idleCheckTimer = null
  }
  presenceMap.clear()
  console.log('[Presence] Manager stopped')
}
