"use client";

import { useEffect, useCallback, useRef, useState } from "react";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { BusEvent } from "@/server/eventBus/types";
import type { OutcomeType } from "@mythxengine/types";

// ============================================================================
// Event Payload Types
// ============================================================================

interface DiceRolledPayload {
  expression: string;
  rolls: number[];
  total: number;
  critical?: "success" | "failure";
}

interface TestResolvedPayload {
  characterId: string;
  characterName: string;
  skill?: string;
  ability: string;
  success: boolean;
  margin: number;
  roll: number;
  critical?: "success" | "failure";
}

interface DamageDealtPayload {
  attackerId?: string;
  attackerName: string;
  defenderId?: string;
  defenderName: string;
  damage: number;
  weapon?: string;
  critical?: boolean;
  outcome?: OutcomeType;
  isGraze?: boolean;
  defeated?: boolean;
  defenderHp?: number;
  defenderMaxHp?: number;
  combat?: unknown;
}

interface StressChangedPayload {
  characterId: string;
  characterName: string;
  previousStress: number;
  newStress: number;
  maxStress: number;
  reason: string;
  cost?: number;
  recovered?: number;
}

interface ClockTickedPayload {
  id: string;
  name: string;
  segments: number;
  filled: number;
  previousFilled?: number;
  type: "countdown" | "progress";
  completed?: boolean;
  triggerEffect?: string;
  reason?: string;
}

interface CharacterUpdatedPayload {
  characterId: string;
  characterName: string;
  changes: Record<string, unknown>;
}

interface PartyRestedPayload {
  restType: "short" | "long" | "camp";
  durationHours: number;
  results: Array<{
    characterId: string;
    characterName: string;
    hpRecovered: number;
    hpBefore: number;
    hpAfter: number;
    hpMax: number;
    stressRecovered: number;
    stressBefore: number;
    stressAfter: number;
    conditionsCleared: string[];
  }>;
}

// ============================================================================
// Game Event Types
// ============================================================================

export type GameEventType =
  | "DICE_ROLLED"
  | "TEST_RESOLVED"
  | "DAMAGE_DEALT"
  | "STRESS_CHANGED"
  | "CLOCK_TICKED"
  | "CHARACTER_UPDATED"
  | "PARTY_RESTED";

export interface GameEvent {
  id: string;
  type: GameEventType;
  timestamp: number;
  payload: unknown;
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Derive OutcomeType from margin and critical flag.
 * Matches the five-tier system: critical ≥10 or nat 20, success ≥0, partial -4 to -1, failure <-4, crit fail nat 1
 */
export function deriveOutcome(margin: number, critical?: "success" | "failure"): OutcomeType {
  if (critical === "success") return "critical_success";
  if (critical === "failure") return "critical_failure";
  if (margin >= 0) return "success";
  if (margin >= -4) return "partial";
  return "failure";
}

// ============================================================================
// Hook
// ============================================================================

const MAX_EVENTS = 50;

/**
 * useGameEventFeed - Subscribes to WebSocket events for the game event feed.
 *
 * Listens to dice, combat, character, and state channels and maintains
 * a capped array of events for display in the GameEventFeed component.
 */
export function useGameEventFeed(sessionId: string) {
  const { subscribe, isConnected } = useEventBusContext();
  const [events, setEvents] = useState<GameEvent[]>([]);
  const eventsRef = useRef(events);
  eventsRef.current = events;

  const addEvent = useCallback((type: GameEventType, busEvent: BusEvent<unknown>) => {
    const gameEvent: GameEvent = {
      id: busEvent.id,
      type,
      timestamp: busEvent.timestamp,
      payload: busEvent.payload,
    };

    setEvents((prev) => {
      const next = [...prev, gameEvent];
      // Cap at MAX_EVENTS, removing oldest
      return next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next;
    });
  }, []);

  useEffect(() => {
    if (!isConnected || !sessionId) return;

    const unsubscribes: Array<() => void> = [];

    // Dice events: DICE_ROLLED, TEST_RESOLVED
    unsubscribes.push(
      subscribe(`session:${sessionId}:dice`, (event) => {
        switch (event.type) {
          case "DICE_ROLLED":
            addEvent("DICE_ROLLED", event);
            break;
          case "TEST_RESOLVED":
            addEvent("TEST_RESOLVED", event);
            break;
        }
      })
    );

    // Combat events: DAMAGE_DEALT
    unsubscribes.push(
      subscribe(`session:${sessionId}:combat`, (event) => {
        if (event.type === "DAMAGE_DEALT") {
          addEvent("DAMAGE_DEALT", event);
        }
      })
    );

    // Character events: CHARACTER_UPDATED, STRESS_CHANGED
    unsubscribes.push(
      subscribe(`session:${sessionId}:character`, (event) => {
        switch (event.type) {
          case "STRESS_CHANGED":
            addEvent("STRESS_CHANGED", event);
            break;
          case "CHARACTER_UPDATED":
            addEvent("CHARACTER_UPDATED", event);
            break;
        }
      })
    );

    // State events: CLOCK_TICKED
    unsubscribes.push(
      subscribe(`session:${sessionId}:state`, (event) => {
        if (event.type === "CLOCK_TICKED") {
          addEvent("CLOCK_TICKED", event);
        }
      })
    );

    // GM events: PARTY_RESTED
    unsubscribes.push(
      subscribe(`session:${sessionId}:gm`, (event) => {
        if (event.type === "PARTY_RESTED") {
          addEvent("PARTY_RESTED", event);
        }
      })
    );

    return () => {
      unsubscribes.forEach((unsub) => {
        unsub();
      });
    };
  }, [sessionId, isConnected, subscribe, addEvent]);

  const clearEvents = useCallback(() => {
    setEvents([]);
  }, []);

  return { events, clearEvents };
}

// Re-export payload types for the feed component
export type {
  DiceRolledPayload,
  TestResolvedPayload,
  DamageDealtPayload,
  StressChangedPayload,
  ClockTickedPayload,
  CharacterUpdatedPayload,
  PartyRestedPayload,
};
