/**
 * Database Adapter
 *
 * Persists important events to the database via Payload CMS.
 * Handles:
 * - Session state persistence on STATE_UPDATE
 * - Chat history persistence
 * - Event logging for audit trail
 */

import { z } from 'zod'
import type { EventBusProvider, BusEvent } from '../types'
import type { EventBusAdapter, AdapterContext } from './types'

// Validation schemas for event payloads
const StateUpdateSchema = z.record(z.string(), z.unknown())

const ChatMessageSchema = z.object({
  role: z.string().optional(),
  content: z.string().optional(),
  author: z.string().optional(),
})

const EventLogSchema = z.object({
  // Allow any shape for event log, as it's just for audit
}).passthrough()

export interface DatabaseAdapterConfig {
  /** Function to get Payload CMS instance */
  getPayload: () => Promise<{
    update: (args: {
      collection: string
      where: Record<string, unknown>
      data: Record<string, unknown>
    }) => Promise<unknown>
    create: (args: {
      collection: string
      data: Record<string, unknown>
    }) => Promise<unknown>
  }>
  /** Enable chat history persistence (default: true) */
  persistChat?: boolean
  /** Enable event logging (default: false in production) */
  enableEventLog?: boolean
}

export function createDatabaseAdapter(config: DatabaseAdapterConfig): EventBusAdapter {
  const {
    getPayload,
    persistChat = true,
    enableEventLog = process.env.NODE_ENV !== 'production',
  } = config

  const unsubscribers: Array<() => void> = []
  let isSetup = false

  /**
   * Persist session state update to database
   */
  async function persistStateUpdate(sessionId: string, event: BusEvent): Promise<void> {
    // Validate payload structure
    const parseResult = StateUpdateSchema.safeParse(event.payload)
    if (!parseResult.success) {
      console.error(
        `[DB-Adapter] Invalid state update payload for ${sessionId}:`,
        parseResult.error.format()
      )
      return
    }

    try {
      const payload = await getPayload()
      const stateData = parseResult.data

      await payload.update({
        collection: 'sessions',
        where: { sessionId: { equals: sessionId } },
        data: {
          state: stateData,
          updatedAt: new Date().toISOString(),
        },
      })

      console.log(`[DB-Adapter] Persisted state for session: ${sessionId}`)
    } catch (error) {
      console.error(`[DB-Adapter] Failed to persist state for ${sessionId}:`, error)
    }
  }

  /**
   * Persist chat message to database
   */
  async function persistChatMessage(sessionId: string, event: BusEvent): Promise<void> {
    if (!persistChat) return

    // Validate payload structure
    const parseResult = ChatMessageSchema.safeParse(event.payload)
    if (!parseResult.success) {
      console.error(
        `[DB-Adapter] Invalid chat message payload for ${sessionId}:`,
        parseResult.error.format()
      )
      return
    }

    try {
      const payload = await getPayload()
      const messageData = parseResult.data

      await payload.create({
        collection: 'chatMessages',
        data: {
          sessionId,
          eventId: event.id,
          role: messageData.role ?? 'unknown',
          content: messageData.content ?? '',
          author: messageData.author ?? event.source?.type ?? 'unknown',
          timestamp: new Date(event.timestamp).toISOString(),
          source: event.source,
        },
      })
    } catch (error) {
      // Chat collection might not exist - that's okay, just log
      if (process.env.NODE_ENV !== 'production') {
        console.debug(`[DB-Adapter] Chat persistence skipped (collection may not exist):`, error)
      }
    }
  }

  /**
   * Log event for audit trail
   */
  async function logEvent(event: BusEvent): Promise<void> {
    if (!enableEventLog) return

    // Validate payload structure (permissive for event log)
    const parseResult = EventLogSchema.safeParse(event.payload)
    if (!parseResult.success) {
      console.error(
        `[DB-Adapter] Invalid event log payload:`,
        parseResult.error.format()
      )
      return
    }

    try {
      const payload = await getPayload()
      const validatedPayload = parseResult.data

      await payload.create({
        collection: 'eventLog',
        data: {
          eventId: event.id,
          eventType: event.type,
          channel: event.channel,
          sessionId: event.sessionId,
          source: event.source,
          timestamp: new Date(event.timestamp).toISOString(),
          payload: JSON.stringify(validatedPayload),
        },
      })
    } catch {
      // Event log collection might not exist - that's okay
    }
  }

  return {
    name: 'database',

    setup(bus: EventBusProvider, _context: AdapterContext): void {
      if (isSetup) {
        console.warn('[DB-Adapter] Already set up')
        return
      }

      // Subscribe to state updates for persistence
      const unsubState = bus.psubscribe('session:*:state', async (channel, event) => {
        if (event.type === 'STATE_UPDATE' || event.type === 'STATE_SYNC') {
          const sessionId = channel.split(':')[1]
          await persistStateUpdate(sessionId, event)

          if (enableEventLog) {
            await logEvent(event)
          }
        }
      })
      unsubscribers.push(unsubState)

      // Subscribe to chat for history
      if (persistChat) {
        const unsubChat = bus.psubscribe('session:*:chat', async (channel, event) => {
          if (event.type === 'CHAT_MESSAGE') {
            const sessionId = channel.split(':')[1]
            await persistChatMessage(sessionId, event)
          }
        })
        unsubscribers.push(unsubChat)
      }

      // Subscribe to important events for logging
      if (enableEventLog) {
        const unsubAgent = bus.psubscribe('session:*:agent', async (_channel, event) => {
          await logEvent(event)
        })
        unsubscribers.push(unsubAgent)

        const unsubAction = bus.psubscribe('session:*:action', async (_channel, event) => {
          await logEvent(event)
        })
        unsubscribers.push(unsubAction)
      }

      isSetup = true
      console.log('[DB-Adapter] Set up with persistence enabled:', {
        chat: persistChat,
        eventLog: enableEventLog,
      })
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
      console.log('[DB-Adapter] Torn down')
    },

    isHealthy(): boolean {
      return isSetup
    },
  }
}
