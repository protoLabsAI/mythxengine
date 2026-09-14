/**
 * SQLite-backed Tool Context
 *
 * Creates a ToolContext that uses the shared SQLite database
 * for persistence and the Event Bus for real-time updates.
 *
 * Replaces payload-tool-context.ts — same interface, direct SQLite backend.
 */

import type {
  ToolContext,
  IEventBus,
  GetRulesFunction,
  SessionState,
  BusEvent,
} from "@mythxengine/types";
import {
  getDb,
  SqliteSessionManager,
  SqliteWorldPackManager,
  WorldMediaManager,
  FileMediaManager,
  ActManager,
  StoryPageManager,
  FrameTurnRequestManager,
  SessionWriteFenceError,
} from "@mythxengine/storage";
import type { Database, SessionWriteFence } from "@mythxengine/storage";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { getEventBus } from "../server/eventBus";
import { DB_PATH, DATA_DIR } from "./data-paths";
import { getRuntimeImageGenConfig } from "../server/imagegen-config";

// Cached singleton instances
let _db: Database | null = null;
let _sessionManager: SqliteSessionManager | null = null;
let _worldPackManager: SqliteWorldPackManager | null = null;
let _worldMediaManager: WorldMediaManager | null = null;
let _sessionMediaManager: FileMediaManager | null = null;
let _actManager: ActManager | null = null;
let _storyPageManager: StoryPageManager | null = null;
let _frameTurnRequestManager: FrameTurnRequestManager | null = null;

/**
 * Get the shared database connection
 */
export function getSharedDb(): Database {
  if (!_db) {
    _db = getDb(DB_PATH);
  }
  return _db;
}

/**
 * Get the shared session manager
 */
export function getSessionManager(): SqliteSessionManager {
  if (!_sessionManager) {
    _sessionManager = new SqliteSessionManager(getSharedDb());
  }
  return _sessionManager;
}

/**
 * Get the shared world pack manager
 */
export function getWorldPackManager(): SqliteWorldPackManager {
  if (!_worldPackManager) {
    _worldPackManager = new SqliteWorldPackManager(getSharedDb());
  }
  return _worldPackManager;
}

/**
 * Get the shared world media manager
 */
export function getWorldMediaManager(): WorldMediaManager {
  if (!_worldMediaManager) {
    _worldMediaManager = new WorldMediaManager(DATA_DIR);
  }
  return _worldMediaManager;
}

/**
 * Get the shared session media manager
 */
export function getSessionMediaManager(): FileMediaManager {
  if (!_sessionMediaManager) {
    _sessionMediaManager = new FileMediaManager(DATA_DIR);
  }
  return _sessionMediaManager;
}

/**
 * Get the shared act manager
 */
export function getActManager(): ActManager {
  if (!_actManager) {
    _actManager = new ActManager(getSharedDb());
  }
  return _actManager;
}

/**
 * Get the shared story-page manager.
 *
 * Phase B (#70) of context compaction. Pages are generated every Nth
 * turn within an act and stored here; the chat route swaps the raw
 * transcript for these pages once Phase C (#71) ships.
 */
export function getStoryPageManager(): StoryPageManager {
  if (!_storyPageManager) {
    _storyPageManager = new StoryPageManager(getSharedDb());
  }
  return _storyPageManager;
}

/** Durable, cross-process frame-turn admission and operation ledger. */
export function getFrameTurnRequestManager(): FrameTurnRequestManager {
  if (!_frameTurnRequestManager) {
    _frameTurnRequestManager = new FrameTurnRequestManager(getSharedDb());
  }
  return _frameTurnRequestManager;
}

/**
 * Create an event bus adapter that bridges to our EventBus
 */
function createEventBusAdapter(): IEventBus {
  const eventBus = getEventBus();

  return {
    publish<T>(channel: string, event: BusEvent<T>) {
      eventBus.publish(channel, {
        id: event.id || `tool_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: event.type,
        channel,
        timestamp: event.timestamp || Date.now(),
        source: { type: "server" },
        sessionId: event.sessionId,
        payload: event.payload,
        // Preserve correlation metadata. The gameplay-events sink reads
        // `meta.causedBy` to populate `gameplay_events.turn_id`, and
        // `targetPlayerIds` is used for client-side filtering of
        // private events. Both were silently dropped before this fix —
        // see the docs on ToolContext.currentTurnId in
        // packages/types/src/tools/shared.ts.
        ...(event.meta !== undefined ? { meta: event.meta } : {}),
        ...(event.targetPlayerIds !== undefined ? { targetPlayerIds: event.targetPlayerIds } : {}),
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

/**
 * Default rules getter — returns the engine's full default
 * `RulesContext` so consumers like `roll_test` can read
 * `rules.mechanics.criticals` etc. without null-checking. The
 * previous implementation returned `{ rules: {} }` (empty) which
 * crashed every roll with "Cannot read properties of undefined
 * (reading 'rollUnder')" once the engine looked at mechanics.
 *
 * Sessions whose world pack carries its own `rules` block can pass
 * a custom `getRules` via `createSqliteToolContext({ getRules })`.
 */
const defaultGetRules: GetRulesFunction = async () => getDefaultRulesContext();

/**
 * Create a ToolContext backed by SQLite
 *
 * Drop-in replacement for createPayloadToolContext.
 */
function fencedSessions(fence: SessionWriteFence): ToolContext["sessions"] {
  const manager = getSessionManager();
  return {
    get: (sessionId) => manager.get(sessionId),
    getOrCreate: async (sessionId) => {
      const session = await manager.get(sessionId);
      if (!session || sessionId !== fence.sessionId) {
        throw new SessionWriteFenceError(fence.sessionId);
      }
      return session;
    },
    // A frame operation owns an existing session. Creating through this
    // scoped context could not be protected by its existing-row lease.
    create: async () => {
      throw new SessionWriteFenceError(fence.sessionId);
    },
    save: (state) => manager.saveFenced(state, fence),
    mutate: (sessionId, change) => manager.mutateFenced(sessionId, fence, change),
    delete: (sessionId) => manager.deleteFenced(sessionId, fence),
    list: () => manager.list(),
    invalidate: (sessionId) => manager.invalidate(sessionId),
  };
}

export function createSqliteToolContext(options?: {
  getRules?: GetRulesFunction;
  writeFence?: SessionWriteFence;
}): ToolContext {
  return {
    sessions: options?.writeFence ? fencedSessions(options.writeFence) : getSessionManager(),
    worldPacks: getWorldPackManager(),
    eventBus: createEventBusAdapter(),
    getRules: options?.getRules || defaultGetRules,
    worldMedia: getWorldMediaManager(),
    sessionMedia: getSessionMediaManager(),
    // Scene art, portraits and item art resolve their provider from here on
    // every generation — the Settings value, persisted to disk (#735).
    imageGen: getRuntimeImageGenConfig,
  };
}

/**
 * Re-export for convenience
 */
export type { ToolContext, SessionState };
