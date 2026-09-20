"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useEventBusContext, type EventBusHandler } from "@/contexts/EventBusContext";

/**
 * Inventory event types from the backend EventBus
 */
const INVENTORY_EVENTS = [
  "ITEM_ADDED",
  "ITEM_REMOVED",
  "ITEM_EQUIPPED",
  "ITEM_UNEQUIPPED",
  "ITEM_USED",
  "ITEM_TRANSFERRED",
  "ITEM_REPAIRED",
  "GOLD_CHANGED",
  "INVENTORY_UPGRADED",
] as const;

type InventoryEventType = (typeof INVENTORY_EVENTS)[number];

/**
 * Recent inventory change for UI animation
 */
export interface InventoryChange {
  type: InventoryEventType;
  itemId?: string;
  itemName?: string;
  goldDelta?: number;
  timestamp: number;
}

/**
 * Return value from useInventoryEvents hook
 */
export interface UseInventoryEventsReturn {
  /** Recent changes for animation purposes */
  recentChanges: InventoryChange[];
  /** Clear recent changes */
  clearChanges: () => void;
  /** Whether any inventory event has been received */
  hasUpdates: boolean;
  /** Timestamp of last inventory event */
  lastUpdateAt: number | null;
}

/**
 * useInventoryEvents - Subscribe to inventory EventBus events
 *
 * Listens for inventory changes on the session's inventory channel
 * and exposes recent changes for UI animation (flash green on add,
 * fade on remove, counter animation on gold change).
 *
 * @param sessionId - Session to subscribe to
 * @param onInventoryChange - Optional callback when inventory changes
 */
export function useInventoryEvents(
  sessionId: string | undefined,
  onInventoryChange?: (change: InventoryChange) => void
): UseInventoryEventsReturn {
  const { subscribe } = useEventBusContext();
  const [recentChanges, setRecentChanges] = useState<InventoryChange[]>([]);
  const [lastUpdateAt, setLastUpdateAt] = useState<number | null>(null);
  const onChangeRef = useRef(onInventoryChange);
  onChangeRef.current = onInventoryChange;

  const clearChanges = useCallback(() => {
    setRecentChanges([]);
  }, []);

  // Subscribe to inventory channel
  useEffect(() => {
    if (!sessionId) return;

    const channel = `session:${sessionId}:inventory`;

    const handler: EventBusHandler = (event) => {
      const eventType = event.type as InventoryEventType;
      if (!INVENTORY_EVENTS.includes(eventType)) return;

      const payload = event.payload as Record<string, unknown>;
      const change: InventoryChange = {
        type: eventType,
        itemId: payload.itemId as string | undefined,
        itemName: payload.itemName as string | undefined,
        goldDelta: payload.amount as number | undefined,
        timestamp: Date.now(),
      };

      setRecentChanges((prev) => [...prev.slice(-9), change]);
      setLastUpdateAt(Date.now());
      onChangeRef.current?.(change);
    };

    const unsubscribe = subscribe(channel, handler);
    return unsubscribe;
  }, [sessionId, subscribe]);

  // Auto-clear old changes after 3 seconds
  useEffect(() => {
    if (recentChanges.length === 0) return;

    const timer = setTimeout(() => {
      const cutoff = Date.now() - 3000;
      setRecentChanges((prev) => prev.filter((c) => c.timestamp > cutoff));
    }, 3000);

    return () => clearTimeout(timer);
  }, [recentChanges]);

  return {
    recentChanges,
    clearChanges,
    hasUpdates: lastUpdateAt !== null,
    lastUpdateAt,
  };
}
