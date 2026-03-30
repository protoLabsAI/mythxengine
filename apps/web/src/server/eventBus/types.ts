/**
 * Event Bus Types
 *
 * Core types for the event bus system. Designed to be Redis-compatible
 * so switching from in-memory to Redis requires zero code changes.
 */

/**
 * Event source - identifies who emitted the event
 */
export type EventSource =
  | { type: "client"; role: "gm" | "player" | "shared"; actorId?: string }
  | { type: "server" }
  | { type: "agent"; nodeId: string }
  | { type: "system" }
  | { type: "service"; id: string };

/**
 * Base event structure for all bus events
 */
export interface BusEvent<T = unknown> {
  /** Unique event ID for deduplication and acknowledgment */
  id: string;
  /** Event type discriminator */
  type: string;
  /** Target channel */
  channel: string;
  /** Unix timestamp in milliseconds */
  timestamp: number;
  /** Who emitted this event */
  source: EventSource;
  /** Session context (if applicable) */
  sessionId?: string;
  /** Event-specific payload */
  payload: T;
  /** Optional metadata */
  meta?: {
    /** ID of event that caused this one */
    causedBy?: string;
    /** Sequence number for ordering within session */
    sequence?: number;
    /** Schema version for payload */
    version?: number;
  };
}

/**
 * Transition animation types — each maps to a CSS keyframe animation.
 * splash     → scanline wipe (CRT boot sequence)
 * combat     → white flash (impact)
 * exploration → fade (gentle crossfade)
 * dialogue   → slide-up (character entrance)
 * transition → dissolve (atmospheric blend)
 */
export type TransitionAnimationType =
  | "scanline"
  | "flash"
  | "fade"
  | "slide-up"
  | "dissolve";

/**
 * Payload for PAGE_TRANSITION events
 */
export interface PageTransitionPayload {
  /** Animation to play when the new page opens */
  transitionType: TransitionAnimationType;
  /** The scene layout type that triggered the transition */
  sceneType: string;
  /** Act number of the new scene */
  actNumber?: number;
}

/**
 * Event handler function
 */
export type EventHandler<T = unknown> = (event: BusEvent<T>) => void | Promise<void>;

/**
 * Pattern handler function (for Redis PSUBSCRIBE)
 */
export type PatternHandler<T = unknown> = (
  channel: string,
  event: BusEvent<T>
) => void | Promise<void>;

/**
 * Event Bus Provider Interface
 *
 * Implemented by MemoryEventBusProvider (dev) and RedisEventBusProvider (prod).
 * All methods use the same semantics regardless of backend.
 */
export interface EventBusProvider {
  /**
   * Subscribe to a specific channel
   * @param channel - Channel name (e.g., "session:abc123:chat")
   * @param handler - Function called when event is published
   * @returns Unsubscribe function
   */
  subscribe<T = unknown>(channel: string, handler: EventHandler<T>): () => void;

  /**
   * Subscribe to a channel pattern (wildcards)
   * Only fully supported by Redis provider.
   * Memory provider emulates basic patterns.
   *
   * @param pattern - Channel pattern (e.g., "session:*:chat")
   * @param handler - Function called with (channel, event)
   * @returns Unsubscribe function
   */
  psubscribe<T = unknown>(pattern: string, handler: PatternHandler<T>): () => void;

  /**
   * Publish event to a channel
   * Fire-and-forget semantics - returns immediately.
   *
   * @param channel - Target channel
   * @param event - Event to publish
   */
  publish<T = unknown>(channel: string, event: BusEvent<T>): void;

  /**
   * Publish event and wait for acknowledgment
   * Throws if no subscriber acknowledges within timeout.
   *
   * @param channel - Target channel
   * @param event - Event to publish
   * @param timeoutMs - Timeout in milliseconds (default: 5000)
   */
  publishAndWait<T = unknown>(
    channel: string,
    event: BusEvent<T>,
    timeoutMs?: number
  ): Promise<void>;

  /**
   * Get count of subscribers for a channel
   * Useful for debugging and health checks.
   */
  getSubscriberCount(channel: string): number;

  /**
   * Get all active channels
   * Useful for debugging.
   */
  getActiveChannels(): string[];

  /**
   * Graceful shutdown
   * Closes connections and cleans up resources.
   */
  close(): Promise<void>;
}

/**
 * Channel builder helpers
 */
export const Channels = {
  /** Chat messages for a session */
  chat: (sessionId: string) => `session:${sessionId}:chat` as const,

  /** State updates for a session */
  state: (sessionId: string) => `session:${sessionId}:state` as const,

  /** World generation progress */
  worldGen: (packId: string) => `world:${packId}:gen` as const,

  /** Player interrupts for a session */
  interrupt: (sessionId: string) => `session:${sessionId}:interrupt` as const,

  /** Agent events for a session */
  agent: (sessionId: string) => `session:${sessionId}:agent` as const,

  /** Player actions for a session */
  action: (sessionId: string) => `session:${sessionId}:action` as const,

  /** Connection status for a session */
  connection: (sessionId: string) => `session:${sessionId}:connection` as const,

  /** Global error channel */
  errors: () => "global:errors" as const,

  /** Global metrics channel */
  metrics: () => "global:metrics" as const,

  /** Dice roll outcomes for a session */
  dice: (sessionId: string) => `session:${sessionId}:dice` as const,

  /** Image generation progress channel */
  imageGen: (requestId: string) => `imagegen:${requestId}:progress` as const,

  /** Image generation requests channel (for service to receive) */
  imageGenRequests: () => "imagegen:requests" as const,

  /** Scene/page transition events for a session */
  scene: (sessionId: string) => `session:${sessionId}:scene` as const,
};

/**
 * Event type constants
 */
export const EventTypes = {
  // Chat events
  CHAT_MESSAGE: "CHAT_MESSAGE",
  CHAT_HISTORY: "CHAT_HISTORY",
  CHAT_CLEARED: "CHAT_CLEARED",
  CHAT_TYPING: "CHAT_TYPING",

  // State events
  STATE_UPDATE: "STATE_UPDATE",
  STATE_SYNC: "STATE_SYNC",

  // World generation events
  WORLDGEN_PROGRESS: "WORLDGEN_PROGRESS",
  WORLDGEN_COMPLETE: "WORLDGEN_COMPLETE",
  WORLDGEN_ERROR: "WORLDGEN_ERROR",

  // Interrupt events
  INTERRUPT_REQUEST: "INTERRUPT_REQUEST",
  INTERRUPT_RESPONSE: "INTERRUPT_RESPONSE",
  INTERRUPT_TIMEOUT: "INTERRUPT_TIMEOUT",
  INTERRUPT_CANCEL: "INTERRUPT_CANCEL",

  // Agent events
  AGENT_THINKING: "AGENT_THINKING",
  AGENT_ACTION: "AGENT_ACTION",
  AGENT_NARRATION: "AGENT_NARRATION",
  AGENT_ERROR: "AGENT_ERROR",

  // Action events
  PLAYER_ACTION: "PLAYER_ACTION",
  ACTION_QUEUED: "ACTION_QUEUED",
  ACTION_PROCESSING: "ACTION_PROCESSING",
  ACTION_RESOLVED: "ACTION_RESOLVED",
  ACTION_REJECTED: "ACTION_REJECTED",

  // Connection events
  CLIENT_CONNECTED: "CLIENT_CONNECTED",
  CLIENT_DISCONNECTED: "CLIENT_DISCONNECTED",
  CLIENT_RECONNECTED: "CLIENT_RECONNECTED",
  CONNECTION_STATUS: "CONNECTION_STATUS",

  // System events
  SESSION_SAVED: "SESSION_SAVED",
  SESSION_LOADED: "SESSION_LOADED",
  ERROR: "ERROR",
  HEARTBEAT: "HEARTBEAT",

  // Dice events
  DICE_ROLLED: "DICE_ROLLED",
  TEST_RESOLVED: "TEST_RESOLVED",

  // Image generation events
  IMAGEGEN_REQUEST: "IMAGEGEN_REQUEST",
  IMAGEGEN_PROGRESS: "IMAGEGEN_PROGRESS",
  IMAGEGEN_COMPLETE: "IMAGEGEN_COMPLETE",
  IMAGEGEN_ERROR: "IMAGEGEN_ERROR",
  IMAGEGEN_CANCEL: "IMAGEGEN_CANCEL",

  // Action round events (multiplayer simultaneous actions)
  ACTION_ROUND_STARTED: "ACTION_ROUND_STARTED",
  ACTION_SUBMITTED: "ACTION_SUBMITTED",
  ACTION_ROUND_COMPLETE: "ACTION_ROUND_COMPLETE",

  // Scene transition events (multiplayer page sync)
  PAGE_TRANSITION: "PAGE_TRANSITION",
} as const;

export type EventType = (typeof EventTypes)[keyof typeof EventTypes];

/**
 * Helper to create a new event with defaults
 */
export function createEvent<T>(
  type: string,
  channel: string,
  payload: T,
  source: EventSource,
  sessionId?: string
): BusEvent<T> {
  return {
    id: `${type.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    channel,
    timestamp: Date.now(),
    source,
    sessionId,
    payload,
  };
}

/**
 * Helper to check if a channel matches a pattern
 * Used by MemoryProvider to emulate Redis PSUBSCRIBE
 */
export function matchesPattern(pattern: string, channel: string): boolean {
  // Convert Redis pattern to regex
  // * matches any sequence of characters except :
  // ** matches any sequence including :

  // First, escape regex metacharacters except * (which we handle specially)
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

  // Then convert glob patterns to regex
  const regexPattern = escaped
    .replace(/\*\*/g, "<<<DOUBLESTAR>>>")
    .replace(/\*/g, "[^:]*")
    .replace(/<<<DOUBLESTAR>>>/g, ".*");

  const regex = new RegExp(`^${regexPattern}$`);
  return regex.test(channel);
}
