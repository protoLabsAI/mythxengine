/**
 * Event Bus Singleton
 *
 * Auto-detects provider based on environment:
 * - If REDIS_URL is set, uses RedisEventBusProvider (future)
 * - Otherwise, uses MemoryEventBusProvider
 *
 * Usage:
 *   import { getEventBus, publish, subscribe } from '@/server/eventBus'
 *
 *   // Get singleton
 *   const bus = getEventBus()
 *
 *   // Or use convenience functions
 *   const unsub = subscribe('session:abc:chat', (event) => { ... })
 *   publish('session:abc:chat', event)
 */

import { MemoryEventBusProvider } from "./providers/memory";
import type { EventBusProvider, BusEvent, EventHandler, PatternHandler } from "./types";

// Re-export types and utilities
export * from "./types";
export { MemoryEventBusProvider } from "./providers/memory";

// Re-export adapters
export * from "./adapters";

// Use a string key on `process` instead of Symbol.for on globalThis.
// Next.js webpack bundles API routes separately, which can create a new
// module scope where globalThis Symbol references don't reliably share
// the same instance. `process` is always the same object across all
// code in the same Node.js process.
const EVENTBUS_KEY = "__rpg_mcp_eventbus__";

const globalStore = process as unknown as Record<string, EventBusProvider | undefined>;

/** Whether we've logged the provider type */
let logged = false;

/**
 * Get the event bus singleton
 * Creates provider on first call based on environment
 * Uses globalThis to share across Next.js module boundaries
 */
export function getEventBus(): EventBusProvider {
  if (!globalStore[EVENTBUS_KEY]) {
    const redisUrl = process.env.REDIS_URL;

    if (redisUrl) {
      // Redis provider - lazy import to avoid bundling when not used
      // TODO: Implement RedisEventBusProvider when needed
      console.warn("[EventBus] REDIS_URL is set but RedisEventBusProvider not yet implemented");
      console.log("[EventBus] Falling back to MemoryEventBusProvider");
      globalStore[EVENTBUS_KEY] = new MemoryEventBusProvider();
    } else {
      if (!logged) {
        console.log("[EventBus] Using MemoryEventBusProvider (set REDIS_URL for Redis)");
        logged = true;
      }
      globalStore[EVENTBUS_KEY] = new MemoryEventBusProvider();
    }
  }

  return globalStore[EVENTBUS_KEY];
}

/**
 * Reset the singleton (for testing)
 */
export async function resetEventBus(): Promise<void> {
  if (globalStore[EVENTBUS_KEY]) {
    await globalStore[EVENTBUS_KEY].close();
    delete globalStore[EVENTBUS_KEY];
    logged = false;
  }
}

/**
 * Convenience: Subscribe to a channel
 */
export function subscribe<T = unknown>(channel: string, handler: EventHandler<T>): () => void {
  return getEventBus().subscribe(channel, handler);
}

/**
 * Convenience: Subscribe to a pattern
 */
export function psubscribe<T = unknown>(pattern: string, handler: PatternHandler<T>): () => void {
  return getEventBus().psubscribe(pattern, handler);
}

/**
 * Convenience: Publish an event
 */
export function publish<T = unknown>(channel: string, event: BusEvent<T>): void {
  getEventBus().publish(channel, event);
}

/**
 * Convenience: Publish and wait for ack
 */
export async function publishAndWait<T = unknown>(
  channel: string,
  event: BusEvent<T>,
  timeoutMs?: number
): Promise<void> {
  return getEventBus().publishAndWait(channel, event, timeoutMs);
}

/**
 * Convenience: Get subscriber count
 */
export function getSubscriberCount(channel: string): number {
  return getEventBus().getSubscriberCount(channel);
}

/**
 * Convenience: Get active channels
 */
export function getActiveChannels(): string[] {
  return getEventBus().getActiveChannels();
}

/**
 * Graceful shutdown hook
 * Call this when the server is shutting down
 */
export async function closeEventBus(): Promise<void> {
  if (globalStore[EVENTBUS_KEY]) {
    await globalStore[EVENTBUS_KEY].close();
    delete globalStore[EVENTBUS_KEY];
  }
}
