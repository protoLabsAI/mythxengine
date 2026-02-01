/**
 * Payload-backed Tool Context
 *
 * Creates a ToolContext that uses PayloadCMS for persistence
 * and the Event Bus for real-time updates.
 */

import type { Payload } from 'payload'
import type {
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  GetRulesFunction,
  SessionState,
  BusEvent,
} from '@rpg-mcp/types'
import { createEmptySession } from '@rpg-mcp/types'
import { getEventBus } from '../server/eventBus'

/**
 * Create a session manager backed by PayloadCMS
 */
function createPayloadSessionManager(payload: Payload): ISessionManager {
  return {
    async get(sessionId: string): Promise<SessionState | null> {
      try {
        const result = await payload.find({
          collection: 'sessions',
          where: { sessionId: { equals: sessionId } },
          limit: 1,
        })

        if (result.docs.length === 0) {
          return null
        }

        // Return the state field which contains the SessionState
        return result.docs[0].state as SessionState
      } catch (err) {
        console.error('[PayloadSessionManager] get error:', err)
        return null
      }
    },

    async getOrCreate(sessionId: string, name?: string): Promise<SessionState> {
      const existing = await this.get(sessionId)
      if (existing) {
        return existing
      }

      // Create new session using the factory from types
      const newState = createEmptySession(sessionId, name || `Session ${sessionId.slice(0, 8)}`)

      await payload.create({
        collection: 'sessions',
        data: {
          sessionId,
          state: newState,
          status: 'active',
          seq: 1,
          gameTime: newState.gameTime,
          metadata: {
            createdAt: new Date(),
            totalToolCalls: 0,
          },
        },
      })

      return newState
    },

    async save(state: SessionState): Promise<void> {
      try {
        const sessionId = state.metadata.id

        // Find the session document
        const result = await payload.find({
          collection: 'sessions',
          where: { sessionId: { equals: sessionId } },
          limit: 1,
        })

        if (result.docs.length === 0) {
          // Create if doesn't exist
          await payload.create({
            collection: 'sessions',
            data: {
              sessionId,
              state,
              worldPackId: state.worldPackId,
              status: 'active',
              seq: 1,
              gameTime: state.gameTime,
              metadata: {
                createdAt: new Date(),
                lastToolCall: new Date(),
                totalToolCalls: 1,
              },
            },
          })
        } else {
          // Update existing
          const doc = result.docs[0]
          await payload.update({
            collection: 'sessions',
            id: doc.id,
            data: {
              state,
              worldPackId: state.worldPackId,
              seq: ((doc.seq as number) || 0) + 1,
              gameTime: state.gameTime,
              metadata: {
                ...(doc.metadata as object),
                lastToolCall: new Date(),
                totalToolCalls: ((doc.metadata as { totalToolCalls?: number })?.totalToolCalls || 0) + 1,
              },
            },
          })
        }
      } catch (err) {
        console.error('[PayloadSessionManager] save error:', err)
        throw err
      }
    },

    async delete(sessionId: string): Promise<void> {
      try {
        const result = await payload.find({
          collection: 'sessions',
          where: { sessionId: { equals: sessionId } },
          limit: 1,
        })

        if (result.docs.length > 0) {
          await payload.delete({
            collection: 'sessions',
            id: result.docs[0].id,
          })
        }
      } catch (err) {
        console.error('[PayloadSessionManager] delete error:', err)
        throw err
      }
    },

    async list(): Promise<string[]> {
      try {
        const result = await payload.find({
          collection: 'sessions',
          limit: 1000,
          sort: '-updatedAt',
        })

        return result.docs.map((doc) => doc.sessionId as string)
      } catch (err) {
        console.error('[PayloadSessionManager] list error:', err)
        return []
      }
    },
  }
}

/**
 * Create a world pack manager backed by PayloadCMS
 */
function createPayloadWorldPackManager(payload: Payload): IWorldPackManager {
  return {
    async get(packId: string): Promise<unknown | null> {
      try {
        const result = await payload.find({
          collection: 'worlds',
          where: { packId: { equals: packId } },
          limit: 1,
        })

        if (result.docs.length === 0) {
          return null
        }

        // Return the compiled field which contains the full world pack
        return result.docs[0].compiled
      } catch (err) {
        console.error('[PayloadWorldPackManager] get error:', err)
        return null
      }
    },

    async getSummary(packId: string): Promise<unknown | null> {
      try {
        const result = await payload.find({
          collection: 'worlds',
          where: { packId: { equals: packId } },
          limit: 1,
        })

        if (result.docs.length === 0) {
          return null
        }

        const doc = result.docs[0]
        // Return a summary without the full compiled data
        return {
          packId: doc.packId,
          name: doc.name,
          tagline: doc.tagline,
          tier: doc.tier,
          aesthetic: doc.aesthetic,
          settings: doc.settings,
          status: doc.status,
        }
      } catch (err) {
        console.error('[PayloadWorldPackManager] getSummary error:', err)
        return null
      }
    },

    async save(packId: string, pack: unknown): Promise<void> {
      try {
        const result = await payload.find({
          collection: 'worlds',
          where: { packId: { equals: packId } },
          limit: 1,
        })

        const packData = pack as {
          meta?: { name?: string; tagline?: string; tier?: string }
          aesthetic?: unknown
          settings?: unknown
        }

        if (result.docs.length === 0) {
          await payload.create({
            collection: 'worlds',
            data: {
              packId,
              name: packData.meta?.name || packId,
              tagline: packData.meta?.tagline,
              tier: packData.meta?.tier || 'medium',
              aesthetic: packData.aesthetic,
              settings: packData.settings,
              compiled: pack,
              status: 'draft',
              generationPhase: 'complete',
              generationProgress: 100,
              createdAt: new Date(),
            },
          })
        } else {
          await payload.update({
            collection: 'worlds',
            id: result.docs[0].id,
            data: {
              compiled: pack,
              name: packData.meta?.name || result.docs[0].name,
            },
          })
        }
      } catch (err) {
        console.error('[PayloadWorldPackManager] save error:', err)
        throw err
      }
    },

    async delete(packId: string): Promise<void> {
      try {
        const result = await payload.find({
          collection: 'worlds',
          where: { packId: { equals: packId } },
          limit: 1,
        })

        if (result.docs.length > 0) {
          await payload.delete({
            collection: 'worlds',
            id: result.docs[0].id,
          })
        }
      } catch (err) {
        console.error('[PayloadWorldPackManager] delete error:', err)
        throw err
      }
    },

    async list(): Promise<string[]> {
      try {
        const result = await payload.find({
          collection: 'worlds',
          limit: 1000,
          sort: '-updatedAt',
        })

        return result.docs.map((doc) => doc.packId as string)
      } catch (err) {
        console.error('[PayloadWorldPackManager] list error:', err)
        return []
      }
    },
  }
}

/**
 * Create an event bus adapter that bridges to our EventBus
 */
function createEventBusAdapter(): IEventBus {
  const eventBus = getEventBus()

  return {
    publish<T>(channel: string, event: BusEvent<T>) {
      eventBus.publish(channel, {
        id: event.id || `tool_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: event.type,
        channel,
        timestamp: event.timestamp || Date.now(),
        source: { type: 'server' },
        sessionId: event.sessionId,
        payload: event.payload,
      })
    },

    subscribe<T>(channel: string, handler: (event: BusEvent<T>) => void): () => void {
      return eventBus.subscribe(channel, (event) => {
        handler(event as BusEvent<T>)
      })
    },

    psubscribe<T>(
      pattern: string,
      handler: (channel: string, event: BusEvent<T>) => void
    ): () => void {
      return eventBus.psubscribe(pattern, (channel, event) => {
        handler(channel, event as BusEvent<T>)
      })
    },
  }
}

/**
 * Default rules getter (returns empty rules)
 * Can be overridden when creating context
 */
const defaultGetRules: GetRulesFunction = async () => ({
  rules: {},
})

/**
 * Create a ToolContext backed by PayloadCMS
 */
export function createPayloadToolContext(
  payload: Payload,
  options?: {
    getRules?: GetRulesFunction
  }
): ToolContext {
  return {
    sessions: createPayloadSessionManager(payload),
    worldPacks: createPayloadWorldPackManager(payload),
    eventBus: createEventBusAdapter(),
    getRules: options?.getRules || defaultGetRules,
  }
}

/**
 * Re-export for convenience
 */
export type { ToolContext, SessionState }
