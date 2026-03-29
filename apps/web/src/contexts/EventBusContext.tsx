"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  ReactNode,
} from "react";
import type { BusEvent, EventSource } from "@/server/eventBus/types";
import type { ConnectionRole } from "@/server/websocket/types";

// ============================================================================
// Types
// ============================================================================

/**
 * Handler for bus events
 */
export type EventBusHandler<T = unknown> = (event: BusEvent<T>) => void;

/**
 * WebSocket connection state
 */
export type ConnectionState = "connecting" | "connected" | "disconnected" | "error";

/**
 * Context value exposed to consumers
 */
export interface EventBusContextValue {
  /** Subscribe to events on a channel. Returns unsubscribe function. */
  subscribe: <T = unknown>(channel: string, handler: EventBusHandler<T>) => () => void;
  /** Publish an event to a channel */
  publish: <T = unknown>(channel: string, type: string, payload: T) => void;
  /** Current connection state */
  connectionState: ConnectionState;
  /** Whether WebSocket is connected */
  isConnected: boolean;
  /** Last received event (for debugging) */
  lastEvent: BusEvent | null;
  /** Manually reconnect */
  reconnect: () => void;
}

// ============================================================================
// Context
// ============================================================================

const EventBusContext = createContext<EventBusContextValue | null>(null);

// ============================================================================
// Provider
// ============================================================================

interface EventBusProviderProps {
  children: ReactNode;
  sessionId: string;
  /** Connection role for event routing (default: "shared") */
  role?: ConnectionRole;
  /** Actor ID for player connections */
  actorId?: string;
  /** Auto-reconnect on disconnect (default: true) */
  autoReconnect?: boolean;
  /** Reconnect delay in ms (default: 1000, uses exponential backoff) */
  reconnectDelay?: number;
  /** Max reconnect attempts (default: 5) */
  maxReconnectAttempts?: number;
}

export function EventBusProvider({
  children,
  sessionId,
  role = "shared",
  actorId,
  autoReconnect = true,
  reconnectDelay = 1000,
  maxReconnectAttempts = 5,
}: EventBusProviderProps) {
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected");
  const [lastEvent, setLastEvent] = useState<BusEvent | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const subscriptionsRef = useRef<Map<string, Set<EventBusHandler>>>(new Map());
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hasConnectedRef = useRef(false);

  // Message deduplication - track last 1000 message IDs
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seenIdsOrderRef = useRef<string[]>([]);
  const MAX_SEEN_IDS = 1000;

  /**
   * Get or create subscription set for a channel
   */
  const getChannelSubscriptions = useCallback((channel: string) => {
    let subs = subscriptionsRef.current.get(channel);
    if (!subs) {
      subs = new Set();
      subscriptionsRef.current.set(channel, subs);
    }
    return subs;
  }, []);

  /**
   * Connect to WebSocket
   */
  const connect = useCallback(() => {
    // Close existing WebSocket before creating new one (handles strict mode remount)
    if (wsRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      oldWs.close(1000, "Reconnecting");
    }

    // Build WebSocket URL with role-based routing
    const protocol =
      typeof window !== "undefined" && window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = typeof window !== "undefined" ? window.location.host : "localhost:3000";

    // Add role and actorId as query params for role-based routing
    const params = new URLSearchParams({ role });
    if (actorId) {
      params.set("actorId", actorId);
    }
    const url = `${protocol}//${host}/ws/game/${sessionId}?${params.toString()}`;

    console.log("[EventBusContext] Connecting to:", url);
    setConnectionState("connecting");

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      // Check if this WebSocket is still current (handles race conditions)
      if (wsRef.current !== ws) {
        ws.close(1000, "Stale connection");
        return;
      }
      console.log("[EventBusContext] Connected");
      setConnectionState("connected");
      reconnectAttemptsRef.current = 0;
      hasConnectedRef.current = true;
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as BusEvent;

        // Message deduplication - skip if we've already seen this ID
        if (data.id && seenIdsRef.current.has(data.id)) {
          console.debug("[EventBusContext] Skipping duplicate message:", data.id);
          return;
        }

        // Track this message ID for deduplication
        if (data.id) {
          seenIdsRef.current.add(data.id);
          seenIdsOrderRef.current.push(data.id);

          // LRU cleanup - remove oldest IDs when we exceed max
          while (seenIdsOrderRef.current.length > MAX_SEEN_IDS) {
            const oldestId = seenIdsOrderRef.current.shift();
            if (oldestId) {
              seenIdsRef.current.delete(oldestId);
            }
          }
        }

        setLastEvent(data);

        // Dispatch to channel subscribers
        const channelSubs = subscriptionsRef.current.get(data.channel);
        if (channelSubs) {
          channelSubs.forEach((handler) => {
            try {
              handler(data);
            } catch (err) {
              console.error("[EventBusContext] Handler error:", err);
            }
          });
        }

        // Also dispatch to wildcard subscribers (pattern matching)
        subscriptionsRef.current.forEach((handlers, pattern) => {
          if (pattern.includes("*") && matchesPattern(pattern, data.channel)) {
            handlers.forEach((handler) => {
              try {
                handler(data);
              } catch (err) {
                console.error("[EventBusContext] Pattern handler error:", err);
              }
            });
          }
        });
      } catch (err) {
        console.error("[EventBusContext] Failed to parse message:", err);
      }
    };

    ws.onclose = (event) => {
      // Don't process close events for replaced connections —
      // a newer WebSocket is already active
      if (wsRef.current !== null && wsRef.current !== ws) return;

      console.log("[EventBusContext] Disconnected:", event.code, event.reason);
      setConnectionState("disconnected");
      wsRef.current = null;

      // Don't reconnect if this connection was intentionally replaced
      // (React strict mode double-mount or component cleanup)
      if (
        event.reason === "Replaced by new connection" ||
        event.reason === "Component unmounting"
      ) {
        return;
      }

      // Auto-reconnect with exponential backoff
      if (autoReconnect && reconnectAttemptsRef.current < maxReconnectAttempts) {
        const delay = reconnectDelay * Math.pow(2, reconnectAttemptsRef.current);
        console.log(
          `[EventBusContext] Reconnecting in ${delay}ms (attempt ${reconnectAttemptsRef.current + 1})`
        );

        reconnectTimerRef.current = setTimeout(() => {
          reconnectAttemptsRef.current++;
          connect();
        }, delay);
      }
    };

    ws.onerror = () => {
      // WebSocket errors don't contain useful info for security reasons.
      // Only log if we've previously connected (unexpected disconnect) or exhausted retries
      if (hasConnectedRef.current || reconnectAttemptsRef.current >= maxReconnectAttempts) {
        console.warn("[EventBusContext] WebSocket connection failed");
      }
      setConnectionState("error");
    };
  }, [sessionId, role, actorId, autoReconnect, reconnectDelay, maxReconnectAttempts]);

  /**
   * Disconnect from WebSocket
   */
  const disconnect = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    reconnectAttemptsRef.current = maxReconnectAttempts; // Prevent auto-reconnect
    wsRef.current?.close();
  }, [maxReconnectAttempts]);

  /**
   * Manual reconnect
   */
  const reconnect = useCallback(() => {
    reconnectAttemptsRef.current = 0;
    disconnect();
    setTimeout(connect, 100);
  }, [connect, disconnect]);

  /**
   * Subscribe to a channel
   */
  const subscribe = useCallback(
    <T = unknown,>(channel: string, handler: EventBusHandler<T>) => {
      const subs = getChannelSubscriptions(channel);
      const typedHandler = handler as EventBusHandler;
      subs.add(typedHandler);

      // Return unsubscribe function
      return () => {
        subs.delete(typedHandler);
        if (subs.size === 0) {
          subscriptionsRef.current.delete(channel);
        }
      };
    },
    [getChannelSubscriptions]
  );

  /**
   * Publish an event
   */
  const publish = useCallback(
    <T = unknown,>(channel: string, type: string, payload: T) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        console.warn("[EventBusContext] Cannot publish - not connected");
        return;
      }

      const event: BusEvent<T> = {
        id: `${type.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type,
        channel,
        timestamp: Date.now(),
        source: { type: "client", role, actorId } as EventSource,
        sessionId,
        payload,
      };

      wsRef.current.send(JSON.stringify(event));
    },
    [sessionId, role, actorId]
  );

  // Connect on mount — follows the WebSocket + React Strict Mode pattern from CLAUDE.md
  useEffect(() => {
    if (!sessionId) return;

    // Reset reconnect counter on fresh mount
    reconnectAttemptsRef.current = 0;
    connect();

    return () => {
      // Clear any pending reconnect timers
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      // Clear ref BEFORE closing to prevent stale onclose callbacks from reconnecting
      const ws = wsRef.current;
      if (ws) {
        wsRef.current = null;
        ws.close(1000, "Component unmounting");
      }
    };
  }, [connect, sessionId]);

  const value: EventBusContextValue = {
    subscribe,
    publish,
    connectionState,
    isConnected: connectionState === "connected",
    lastEvent,
    reconnect,
  };

  return <EventBusContext.Provider value={value}>{children}</EventBusContext.Provider>;
}

// ============================================================================
// Hook
// ============================================================================

/**
 * Hook to access event bus context
 * @throws if used outside of EventBusProvider
 */
export function useEventBusContext(): EventBusContextValue {
  const context = useContext(EventBusContext);
  if (!context) {
    throw new Error("useEventBusContext must be used within an EventBusProvider");
  }
  return context;
}

/**
 * Hook to subscribe to events on a channel
 * Automatically handles subscription cleanup
 */
export function useEventListener<T = unknown>(
  channel: string,
  handler: EventBusHandler<T>,
  deps: React.DependencyList = []
) {
  const { subscribe } = useEventBusContext();

  useEffect(() => {
    const unsubscribe = subscribe(channel, handler);
    return unsubscribe;
  }, [channel, subscribe, handler, ...deps]);
}

// ============================================================================
// Utilities
// ============================================================================

/**
 * Check if a channel matches a pattern (supports * wildcard)
 */
function matchesPattern(pattern: string, channel: string): boolean {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const regexPattern = escaped
    .replace(/\*\*/g, "<<<DOUBLESTAR>>>")
    .replace(/\*/g, "[^:]*")
    .replace(/<<<DOUBLESTAR>>>/g, ".*");
  const regex = new RegExp(`^${regexPattern}$`);
  return regex.test(channel);
}
