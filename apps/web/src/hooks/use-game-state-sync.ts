"use client";

import { useEffect, useState } from "react";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { useGameState } from "@/contexts/GameStateContext";
import type {
  CharacterSnapshot,
  CombatSnapshot,
  TimeSnapshot,
  GameSnapshot,
} from "@mythxengine/types";
import type { TurnSnapshot } from "@/server/game-loop/turns";

/**
 * Event payload types for game state sync
 */
interface CharacterUpdatedPayload {
  characterId: string;
  characterName: string;
  changes: Record<string, unknown>;
  character?: CharacterSnapshot;
}

interface CombatPayload {
  combat: CombatSnapshot | null;
}

interface TimePayload {
  time: TimeSnapshot;
}

interface ClockPayload {
  id: string;
  name: string;
  segments: number;
  filled: number;
  type: "countdown" | "progress";
}

/**
 * GM channel event types
 */
interface GMEventPayload {
  type: "gm_only";
  message?: string;
}

/**
 * Type guard for TimePayload
 */
function _isTimePayload(payload: unknown): payload is TimePayload {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "time" in payload &&
    typeof (payload as TimePayload).time === "object"
  );
}

/**
 * Type guard for ClockPayload
 */
function isClockPayload(payload: unknown): payload is ClockPayload {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "id" in payload &&
    "name" in payload &&
    "segments" in payload &&
    "filled" in payload
  );
}

/**
 * Type guard for snapshot payload
 */
function _isSnapshotPayload(payload: unknown): payload is {
  worldPackId: string | null;
  characters: CharacterSnapshot[];
  combat: CombatSnapshot | null;
  time: TimeSnapshot;
  lastUpdated: string;
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "characters" in payload &&
    "time" in payload &&
    "lastUpdated" in payload
  );
}

/**
 * Type guard for stress changed payload
 */
function hasStressChangedPayload(payload: unknown): payload is {
  characterId: string;
  characterName: string;
  previousStress: number;
  newStress: number;
  maxStress: number;
  reason: string;
  cost?: number;
  recovered?: number;
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "characterId" in payload &&
    "newStress" in payload &&
    "maxStress" in payload
  );
}

/**
 * Type guard for trauma gained payload
 */
function hasTraumaGainedPayload(payload: unknown): payload is {
  characterId: string;
  characterName: string;
  trauma: string;
  totalTraumas: number;
  triggerReason: string;
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "characterId" in payload &&
    "trauma" in payload &&
    "totalTraumas" in payload
  );
}

/**
 * useGameStateSync - Subscribes to EventBus for real-time game state updates
 *
 * This hook connects the WebSocket EventBus to the GameStateContext reducer.
 * When events are broadcast over WebSocket, this hook dispatches the appropriate
 * actions to update local state.
 *
 * Event Channels:
 * - session:{id}:state - General state updates
 * - session:{id}:character - Character updates
 * - session:{id}:combat - Combat updates
 *
 * @param sessionId - Session ID to subscribe to
 */
/**
 * Turn snapshot payload from TURN_CHANGED events
 */
interface TurnChangedPayload {
  turnSnapshot: TurnSnapshot;
}

export function useGameStateSync(sessionId: string) {
  const { subscribe, isConnected } = useEventBusContext();
  const { dispatch, refreshState } = useGameState();
  const [turnSnapshot, setTurnSnapshot] = useState<TurnSnapshot | null>(null);

  useEffect(() => {
    if (!isConnected || !sessionId) return;

    // Catch-up refetch on (re)connect. The bus is at-most-once: events
    // emitted while the WS was down are gone, so without this the
    // sidebar / hud silently drift after a network blip, tab background,
    // or dev-server restart. Cheap (one /api/sessions GET) and only
    // fires on the connect edge — the dependency array tracks
    // isConnected, so a stable connection doesn't refetch repeatedly.
    // See docs/audits/chat-flow-audit.md §2.3.
    void refreshState();

    const unsubscribes: Array<() => void> = [];

    // Subscribe to character updates (CHARACTER_UPDATED, STRESS_CHANGED, TRAUMA_GAINED)
    unsubscribes.push(
      subscribe<CharacterUpdatedPayload>(`session:${sessionId}:character`, (event) => {
        switch (event.type) {
          case "CHARACTER_UPDATED": {
            // Use the full character snapshot from the payload if available
            if (event.payload?.character) {
              dispatch({ type: "UPDATE_CHARACTER", payload: event.payload.character });
            }
            break;
          }
          case "STRESS_CHANGED": {
            if (hasStressChangedPayload(event.payload)) {
              dispatch({
                type: "UPDATE_CHARACTER_STRESS",
                payload: {
                  characterId: event.payload.characterId,
                  stress: event.payload.newStress,
                  maxStress: event.payload.maxStress,
                },
              });
            }
            break;
          }
          case "TRAUMA_GAINED": {
            // Trauma events don't include a full snapshot, so we log for awareness.
            // The character will be updated on the next CHARACTER_UPDATED or snapshot sync.
            if (hasTraumaGainedPayload(event.payload)) {
              console.log(
                "[useGameStateSync] Trauma gained:",
                event.payload.characterName,
                event.payload.trauma
              );
            }
            break;
          }
        }
      })
    );

    // Subscribe to combat updates
    unsubscribes.push(
      subscribe<CombatPayload>(`session:${sessionId}:combat`, (event) => {
        const combatEvents = [
          "COMBAT_STARTED",
          "COMBAT_ENDED",
          "TURN_ADVANCED",
          "DAMAGE_DEALT",
          "DAMAGE_TAKEN",
        ];
        if (combatEvents.includes(event.type) && event.payload?.combat !== undefined) {
          dispatch({ type: "UPDATE_COMBAT", payload: event.payload.combat });
        }
      })
    );

    // Subscribe to general state updates (STATE_SYNC, clocks, play mode, etc.)
    unsubscribes.push(
      subscribe<unknown>(`session:${sessionId}:state`, (event) => {
        switch (event.type) {
          case "STATE_SYNC": {
            // Full game snapshot from the game loop after each tool execution
            const payload = event.payload as { snapshot?: GameSnapshot } | undefined;
            if (payload?.snapshot) {
              dispatch({ type: "SET_SNAPSHOT", payload: payload.snapshot });
              // Also sync play mode if available in the session
              if ((payload as Record<string, unknown>).playMode) {
                dispatch({
                  type: "SET_PLAY_MODE",
                  payload: (payload as Record<string, unknown>).playMode as "interactive" | "auto",
                });
              }
            }
            break;
          }
          case "CLOCK_TICKED":
          case "CLOCK_STARTED": {
            if (isClockPayload(event.payload)) {
              dispatch({
                type: "UPDATE_CLOCK",
                payload: {
                  id: event.payload.id,
                  name: event.payload.name,
                  segments: event.payload.segments,
                  filled: event.payload.filled,
                  type: event.payload.type,
                },
              });
            }
            break;
          }
          case "TURN_CHANGED": {
            const payload = event.payload as TurnChangedPayload | undefined;
            if (payload?.turnSnapshot) {
              setTurnSnapshot(payload.turnSnapshot);
            }
            break;
          }
          case "TIME_ADVANCED": {
            // Validate the shape before dispatching — an unchecked cast
            // can let a malformed event slip through and feed garbage to
            // UPDATE_TIME, which downstream consumers assume is well-typed.
            const raw = event.payload as { time?: unknown } | undefined;
            const t = raw?.time;
            if (
              typeof t === "object" &&
              t !== null &&
              typeof (t as { day?: unknown }).day === "number" &&
              typeof (t as { hour?: unknown }).hour === "number" &&
              typeof (t as { minute?: unknown }).minute === "number" &&
              typeof (t as { formatted?: unknown }).formatted === "string"
            ) {
              dispatch({
                type: "UPDATE_TIME",
                payload: t as { day: number; hour: number; minute: number; formatted: string },
              });
            }
            break;
          }
        }
      })
    );

    // Subscribe to GM-specific updates
    unsubscribes.push(
      subscribe<GMEventPayload>(`session:${sessionId}:gm`, (_event) => {
        // Handle GM-specific events if needed
        // Events are logged in the event bus if needed
      })
    );

    return () => {
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [sessionId, isConnected, subscribe, dispatch, refreshState]);

  return { turnSnapshot };
}
