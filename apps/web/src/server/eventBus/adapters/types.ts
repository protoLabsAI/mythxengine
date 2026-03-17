/**
 * Event Bus Adapter Types
 *
 * Adapters separate concerns:
 * - WebSocket: Client communication
 * - Database: State persistence
 * - Agent: LangGraph integration
 *
 * Each adapter can fail independently without affecting others.
 */

import type { EventBusProvider, BusEvent } from "../types";
import type { SessionConnections } from "../../websocket/types";
import type { Payload } from "payload";

/**
 * Adapter lifecycle interface
 *
 * Adapters register with the event bus and can:
 * - Subscribe to specific channels/patterns
 * - Publish events to the bus
 * - Transform events as they flow through
 */
export interface EventBusAdapter {
  /** Unique adapter name for logging/debugging */
  readonly name: string;

  /**
   * Set up the adapter
   * Called once when the adapter is registered with the bus
   *
   * @param bus - The event bus provider to interact with
   * @param context - Shared context for adapters
   */
  setup(bus: EventBusProvider, context: AdapterContext): void | Promise<void>;

  /**
   * Tear down the adapter
   * Called when the bus is shutting down or adapter is being removed
   * Should clean up all subscriptions and resources
   */
  teardown(): void | Promise<void>;

  /**
   * Check if the adapter is healthy
   * Used for status monitoring
   */
  isHealthy(): boolean;
}

/**
 * Shared context available to all adapters
 */
export interface AdapterContext {
  /** Publish an event to the bus (with adapter source tracking) */
  publish: <T>(channel: string, event: BusEvent<T>) => void;

  /** Get current session connections for WebSocket routing */
  getSessionConnections?: (sessionId: string) => SessionConnections | undefined;

  /** Get payload CMS client (for DB adapter) */
  getPayload?: () => Promise<Payload>;
}

/**
 * Registry for managing adapters
 */
export interface AdapterRegistry {
  /** Register an adapter */
  register(adapter: EventBusAdapter): void;

  /** Unregister an adapter by name */
  unregister(name: string): void;

  /** Get an adapter by name */
  get(name: string): EventBusAdapter | undefined;

  /** Get all registered adapters */
  getAll(): EventBusAdapter[];

  /** Set up all adapters */
  setupAll(bus: EventBusProvider, context: AdapterContext): Promise<void>;

  /** Tear down all adapters */
  teardownAll(): Promise<void>;
}

/**
 * Create a new adapter registry
 */
export function createAdapterRegistry(): AdapterRegistry {
  const adapters = new Map<string, EventBusAdapter>();

  return {
    register(adapter: EventBusAdapter): void {
      if (adapters.has(adapter.name)) {
        console.warn(`[AdapterRegistry] Replacing existing adapter: ${adapter.name}`);
      }
      adapters.set(adapter.name, adapter);
      console.log(`[AdapterRegistry] Registered adapter: ${adapter.name}`);
    },

    unregister(name: string): void {
      const adapter = adapters.get(name);
      if (adapter) {
        adapters.delete(name);
        console.log(`[AdapterRegistry] Unregistered adapter: ${name}`);
      }
    },

    get(name: string): EventBusAdapter | undefined {
      return adapters.get(name);
    },

    getAll(): EventBusAdapter[] {
      return Array.from(adapters.values());
    },

    async setupAll(bus: EventBusProvider, context: AdapterContext): Promise<void> {
      const setupPromises = Array.from(adapters.values()).map(async (adapter) => {
        try {
          console.log(`[AdapterRegistry] Setting up adapter: ${adapter.name}`);
          await adapter.setup(bus, context);
          console.log(`[AdapterRegistry] Adapter ready: ${adapter.name}`);
        } catch (error) {
          console.error(`[AdapterRegistry] Failed to set up adapter ${adapter.name}:`, error);
          // Continue with other adapters - one failure shouldn't break others
        }
      });

      await Promise.all(setupPromises);
    },

    async teardownAll(): Promise<void> {
      const teardownPromises = Array.from(adapters.values()).map(async (adapter) => {
        try {
          console.log(`[AdapterRegistry] Tearing down adapter: ${adapter.name}`);
          await adapter.teardown();
        } catch (error) {
          console.error(`[AdapterRegistry] Failed to tear down adapter ${adapter.name}:`, error);
        }
      });

      await Promise.all(teardownPromises);
      adapters.clear();
    },
  };
}
