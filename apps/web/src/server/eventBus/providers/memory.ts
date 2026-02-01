/**
 * Memory Event Bus Provider
 *
 * In-memory implementation of EventBusProvider for local development.
 * Uses Map/Set for O(1) lookups. Thread-safe within a single Node.js process.
 *
 * Limitations vs Redis:
 * - Single process only (no cross-server communication)
 * - No persistence (events lost on restart)
 * - Pattern matching is emulated (less efficient than Redis)
 */

import type { EventBusProvider, EventHandler, PatternHandler, BusEvent } from '../types'
import { matchesPattern } from '../types'

interface PatternSubscription<T = unknown> {
  pattern: string
  handler: PatternHandler<T>
}

export class MemoryEventBusProvider implements EventBusProvider {
  /** Channel -> Set of handlers */
  private channels = new Map<string, Set<EventHandler>>()

  /** Pattern subscriptions (for psubscribe emulation) */
  private patterns: PatternSubscription[] = []

  /** Pending acknowledgments for publishAndWait */
  private pendingAcks = new Map<string, { resolve: () => void; reject: (err: Error) => void }>()

  /** Whether the provider is closed */
  private closed = false

  /**
   * Subscribe to a specific channel
   */
  subscribe<T = unknown>(channel: string, handler: EventHandler<T>): () => void {
    if (this.closed) {
      console.warn('[EventBus] Cannot subscribe - provider is closed')
      return () => {}
    }

    if (!this.channels.has(channel)) {
      this.channels.set(channel, new Set())
    }

    const handlers = this.channels.get(channel)!
    handlers.add(handler as EventHandler)

    // Return unsubscribe function
    return () => {
      handlers.delete(handler as EventHandler)
      if (handlers.size === 0) {
        this.channels.delete(channel)
      }
    }
  }

  /**
   * Subscribe to a channel pattern
   * Emulates Redis PSUBSCRIBE by checking all publishes against pattern
   */
  psubscribe<T = unknown>(pattern: string, handler: PatternHandler<T>): () => void {
    if (this.closed) {
      console.warn('[EventBus] Cannot psubscribe - provider is closed')
      return () => {}
    }

    const subscription: PatternSubscription<T> = { pattern, handler: handler as PatternHandler }
    this.patterns.push(subscription as PatternSubscription)

    // Return unsubscribe function
    return () => {
      const index = this.patterns.indexOf(subscription as PatternSubscription)
      if (index !== -1) {
        this.patterns.splice(index, 1)
      }
    }
  }

  /**
   * Publish event to a channel
   */
  publish<T = unknown>(channel: string, event: BusEvent<T>): void {
    if (this.closed) {
      console.warn('[EventBus] Cannot publish - provider is closed')
      return
    }

    // Direct channel subscribers
    const handlers = this.channels.get(channel)
    if (handlers && handlers.size > 0) {
      for (const handler of handlers) {
        try {
          const result = handler(event as BusEvent)
          // If handler returns a promise, we don't await it (fire-and-forget)
          if (result instanceof Promise) {
            result.catch((err) => {
              console.error(`[EventBus] Async handler error on ${channel}:`, err)
            })
          }
        } catch (err) {
          console.error(`[EventBus] Handler error on ${channel}:`, err)
        }
      }
    }

    // Pattern subscribers
    for (const { pattern, handler } of this.patterns) {
      if (matchesPattern(pattern, channel)) {
        try {
          const result = handler(channel, event as BusEvent)
          if (result instanceof Promise) {
            result.catch((err) => {
              console.error(`[EventBus] Pattern handler error (${pattern}):`, err)
            })
          }
        } catch (err) {
          console.error(`[EventBus] Pattern handler error (${pattern}):`, err)
        }
      }
    }

    // Check for pending acks
    const ackKey = `${channel}:${event.id}`
    const pending = this.pendingAcks.get(ackKey)
    if (pending) {
      pending.resolve()
      this.pendingAcks.delete(ackKey)
    }
  }

  /**
   * Publish and wait for acknowledgment
   */
  async publishAndWait<T = unknown>(
    channel: string,
    event: BusEvent<T>,
    timeoutMs = 5000
  ): Promise<void> {
    if (this.closed) {
      throw new Error('Cannot publishAndWait - provider is closed')
    }

    const handlers = this.channels.get(channel)
    if (!handlers || handlers.size === 0) {
      throw new Error(`No subscribers on channel ${channel}`)
    }

    return new Promise<void>((resolve, reject) => {
      const ackKey = `${channel}:${event.id}`

      // Set up timeout
      const timer = setTimeout(() => {
        this.pendingAcks.delete(ackKey)
        reject(new Error(`Timeout waiting for ack on ${channel}`))
      }, timeoutMs)

      // Store pending ack
      this.pendingAcks.set(ackKey, {
        resolve: () => {
          clearTimeout(timer)
          resolve()
        },
        reject: (err) => {
          clearTimeout(timer)
          reject(err)
        },
      })

      // Publish the event
      this.publish(channel, event)
    })
  }

  /**
   * Get subscriber count for a channel
   */
  getSubscriberCount(channel: string): number {
    const handlers = this.channels.get(channel)
    return handlers?.size ?? 0
  }

  /**
   * Get all active channels
   */
  getActiveChannels(): string[] {
    return Array.from(this.channels.keys())
  }

  /**
   * Graceful shutdown
   */
  async close(): Promise<void> {
    this.closed = true

    // Reject all pending acks
    for (const [, pending] of this.pendingAcks) {
      pending.reject(new Error('Provider closed'))
    }
    this.pendingAcks.clear()

    // Clear all subscriptions
    this.channels.clear()
    this.patterns = []

    console.log('[EventBus] Memory provider closed')
  }

  /**
   * Debug: Get internal state
   */
  getDebugInfo(): {
    channelCount: number
    patternCount: number
    pendingAckCount: number
    channels: Record<string, number>
  } {
    const channels: Record<string, number> = {}
    for (const [channel, handlers] of this.channels) {
      channels[channel] = handlers.size
    }

    return {
      channelCount: this.channels.size,
      patternCount: this.patterns.length,
      pendingAckCount: this.pendingAcks.size,
      channels,
    }
  }
}
