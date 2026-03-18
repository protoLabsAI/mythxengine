/**
 * In-Memory Event Bus
 *
 * Lightweight pub/sub for real-time game events within a single process.
 * Bridges tool events to WebSocket clients.
 */

import type { IEventBus, BusEvent } from "@rpg-mcp/types";

type EventHandler<T = unknown> = (event: BusEvent<T>) => void | Promise<void>;
type PatternHandler<T = unknown> = (channel: string, event: BusEvent<T>) => void | Promise<void>;

interface PatternSubscription {
  pattern: string;
  handler: PatternHandler;
}

/**
 * Check if a channel matches a glob pattern (Redis PSUBSCRIBE style).
 * `*` matches any characters except `:`, `**` matches anything.
 */
function matchesPattern(pattern: string, channel: string): boolean {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const regexPattern = escaped
    .replace(/\*\*/g, "<<<DOUBLESTAR>>>")
    .replace(/\*/g, "[^:]*")
    .replace(/<<<DOUBLESTAR>>>/g, ".*");
  return new RegExp(`^${regexPattern}$`).test(channel);
}

export class MemoryEventBus {
  private channels = new Map<string, Set<EventHandler>>();
  private patterns: PatternSubscription[] = [];

  subscribe<T = unknown>(channel: string, handler: EventHandler<T>): () => void {
    if (!this.channels.has(channel)) {
      this.channels.set(channel, new Set());
    }
    const handlers = this.channels.get(channel)!;
    handlers.add(handler as EventHandler);

    return () => {
      handlers.delete(handler as EventHandler);
      if (handlers.size === 0) {
        this.channels.delete(channel);
      }
    };
  }

  psubscribe<T = unknown>(pattern: string, handler: PatternHandler<T>): () => void {
    const sub: PatternSubscription = {
      pattern,
      handler: handler as PatternHandler,
    };
    this.patterns.push(sub);

    return () => {
      const idx = this.patterns.indexOf(sub);
      if (idx !== -1) this.patterns.splice(idx, 1);
    };
  }

  publish<T = unknown>(channel: string, event: BusEvent<T>): void {
    // Direct channel subscribers
    const handlers = this.channels.get(channel);
    if (handlers) {
      for (const handler of handlers) {
        try {
          const result = handler(event as BusEvent);
          if (result instanceof Promise) {
            result.catch((err) => console.error(`[EventBus] Handler error on ${channel}:`, err));
          }
        } catch (err) {
          console.error(`[EventBus] Handler error on ${channel}:`, err);
        }
      }
    }

    // Pattern subscribers
    for (const { pattern, handler } of this.patterns) {
      if (matchesPattern(pattern, channel)) {
        try {
          const result = handler(channel, event as BusEvent);
          if (result instanceof Promise) {
            result.catch((err) =>
              console.error(`[EventBus] Pattern handler error (${pattern}):`, err)
            );
          }
        } catch (err) {
          console.error(`[EventBus] Pattern handler error (${pattern}):`, err);
        }
      }
    }
  }

  close(): void {
    this.channels.clear();
    this.patterns = [];
  }
}

/**
 * Create an IEventBus adapter that bridges to our MemoryEventBus.
 * Used to inject into ToolContext for shared tools.
 */
export function createEventBusAdapter(bus: MemoryEventBus): IEventBus {
  return {
    publish<T>(channel: string, event: BusEvent<T>) {
      bus.publish(channel, {
        id: event.id || `tool_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: event.type,
        channel,
        timestamp: event.timestamp || Date.now(),
        source: { type: "system", id: "desktop-server" },
        sessionId: event.sessionId,
        payload: event.payload,
      });
    },

    subscribe<T>(channel: string, handler: (event: BusEvent<T>) => void): () => void {
      return bus.subscribe(channel, (event) => {
        handler(event as BusEvent<T>);
      });
    },

    psubscribe<T>(
      pattern: string,
      handler: (channel: string, event: BusEvent<T>) => void
    ): () => void {
      return bus.psubscribe(pattern, (channel, event) => {
        handler(channel, event as BusEvent<T>);
      });
    },
  };
}

/** Channel builder helpers (matches apps/web/src/server/eventBus/types.ts) */
export const Channels = {
  chat: (sessionId: string) => `session:${sessionId}:chat` as const,
  state: (sessionId: string) => `session:${sessionId}:state` as const,
  worldGen: (packId: string) => `world:${packId}:gen` as const,
  dice: (sessionId: string) => `session:${sessionId}:dice` as const,
  imageGen: (requestId: string) => `imagegen:${requestId}:progress` as const,
  imageGenRequests: () => "imagegen:requests" as const,
};
