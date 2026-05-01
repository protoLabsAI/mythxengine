/**
 * Game Loop Tool Context
 *
 * Creates a ToolContext for the game loop service using:
 * - SQLite-backed session and world pack managers (shared singleton)
 * - EventBus adapter bridging @mythxengine/types IEventBus to our EventBusProvider
 */

import type { ToolContext, IEventBus, BusEvent, GetRulesFunction } from "@mythxengine/types";
import { getSessionManager, getWorldPackManager } from "../../lib/sqlite-tool-context";
import { getEventBus } from "../eventBus";

/**
 * Default rules getter (returns empty rules)
 */
const defaultGetRules: GetRulesFunction = async () => ({
  rules: {},
});

/**
 * Create an IEventBus adapter that bridges to our EventBusProvider singleton
 */
function createGameLoopEventBusAdapter(): IEventBus {
  const eventBus = getEventBus();

  return {
    publish<T>(channel: string, event: BusEvent<T>) {
      eventBus.publish(channel, {
        id: event.id || `gameloop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: event.type,
        channel,
        timestamp: event.timestamp || Date.now(),
        source: { type: "server" },
        sessionId: event.sessionId,
        payload: event.payload,
      });
    },

    subscribe<T>(channel: string, handler: (event: BusEvent<T>) => void): () => void {
      return eventBus.subscribe(channel, (event) => {
        handler(event as BusEvent<T>);
      });
    },

    psubscribe<T>(
      pattern: string,
      handler: (channel: string, event: BusEvent<T>) => void
    ): () => void {
      return eventBus.psubscribe(pattern, (channel, event) => {
        handler(channel, event as BusEvent<T>);
      });
    },
  };
}

// Singleton context for the game loop service
let _gameLoopContext: ToolContext | null = null;

/**
 * Get or create the singleton ToolContext for the game loop service.
 *
 * Uses the shared SQLite managers and the EventBus singleton so all
 * tool executions share the same database connection and event bus.
 */
export function getGameLoopContext(): ToolContext {
  if (!_gameLoopContext) {
    _gameLoopContext = {
      sessions: getSessionManager(),
      worldPacks: getWorldPackManager(),
      eventBus: createGameLoopEventBusAdapter(),
      getRules: defaultGetRules,
    };
  }
  return _gameLoopContext;
}
