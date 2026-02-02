"use client";

import { useEffect } from "react";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { useGameState } from "@/contexts/GameStateContext";
import type { CharacterSnapshot, CombatSnapshot, TimeSnapshot } from "@rpg-mcp/types";

/**
 * Event payload types for game state sync
 */
interface CharacterUpdatedPayload {
  character: CharacterSnapshot;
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
export function useGameStateSync(sessionId: string) {
  const { subscribe, isConnected } = useEventBusContext();
  const { dispatch } = useGameState();

  useEffect(() => {
    if (!isConnected || !sessionId) return;

    const unsubscribes: Array<() => void> = [];

    // Subscribe to character updates
    unsubscribes.push(
      subscribe<CharacterUpdatedPayload>(`session:${sessionId}:character`, (event) => {
        if (event.type === "CHARACTER_UPDATED" && event.payload?.character) {
          dispatch({ type: "UPDATE_CHARACTER", payload: event.payload.character });
        }
      })
    );

    // Subscribe to combat updates
    unsubscribes.push(
      subscribe<CombatPayload>(`session:${sessionId}:combat`, (event) => {
        const combatEvents = ["COMBAT_STARTED", "COMBAT_ENDED", "TURN_ADVANCED", "DAMAGE_DEALT"];
        if (combatEvents.includes(event.type) && event.payload?.combat !== undefined) {
          dispatch({ type: "UPDATE_COMBAT", payload: event.payload.combat });
        }
      })
    );

    // Subscribe to general state updates (time, clocks, etc.)
    unsubscribes.push(
      subscribe<unknown>(`session:${sessionId}:state`, (event) => {
        switch (event.type) {
          case "TIME_ADVANCED": {
            const timePayload = event.payload as TimePayload;
            if (timePayload?.time) {
              dispatch({ type: "UPDATE_TIME", payload: timePayload.time });
            }
            break;
          }
          case "CLOCK_TICKED":
          case "CLOCK_STARTED": {
            const clockPayload = event.payload as ClockPayload;
            if (clockPayload?.id) {
              dispatch({
                type: "UPDATE_CLOCK",
                payload: {
                  id: clockPayload.id,
                  name: clockPayload.name,
                  segments: clockPayload.segments,
                  filled: clockPayload.filled,
                  type: clockPayload.type,
                },
              });
            }
            break;
          }
          case "SNAPSHOT_UPDATED": {
            // Full snapshot sync
            const snapshot = event.payload as {
              worldPackId: string | null;
              characters: CharacterSnapshot[];
              combat: CombatSnapshot | null;
              time: TimeSnapshot;
              lastUpdated: string;
            };
            if (snapshot) {
              dispatch({ type: "SET_SNAPSHOT", payload: { ...snapshot, sessionId } });
            }
            break;
          }
        }
      })
    );

    // Subscribe to GM-specific updates
    unsubscribes.push(
      subscribe<unknown>(`session:${sessionId}:gm`, (event) => {
        // Handle GM-specific events if needed
        console.log("[useGameStateSync] GM event:", event.type);
      })
    );

    return () => {
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [sessionId, isConnected, subscribe, dispatch]);
}
