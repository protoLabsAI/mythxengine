"use client";

import { useEffect, useRef } from "react";
import { useCoAgent } from "@copilotkit/react-core";
import { useGameState } from "@/contexts/GameStateContext";
import type { AgentState, GameEventForSync } from "@rpg-mcp/types";

/**
 * useAgentEventConsumer - Consumes pendingEvents from agent state
 *
 * This hook bridges the LangGraph agent's pendingEvents to the GameStateContext.
 * When the agent emits events (dice rolls, character updates, etc.), they accumulate
 * in agent state. This hook processes them and dispatches to the reducer.
 *
 * Event Flow:
 * 1. Agent tool emits event → added to pendingEvents in agent state
 * 2. CopilotKit syncs state to frontend → useCoAgent updates
 * 3. This hook detects new events → dispatches to GameStateContext
 * 4. UI components re-render with updated state
 *
 * @param agentName - Name of the CopilotKit agent (default: "rpgAgent")
 */
export function useAgentEventConsumer(agentName = "rpgAgent") {
  const { dispatch } = useGameState();
  const { state: agentState } = useCoAgent<AgentState>({ name: agentName });

  // Track processed events to avoid duplicates
  const processedEventsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const events = agentState?.pendingEvents;
    if (!events || events.length === 0) return;

    // Process new events
    events.forEach((event, index) => {
      // Create a unique key for this event using timestamp and index to ensure uniqueness
      const eventKey = `${event.type}-${event.timestamp}-${index}`;

      // Skip already processed events
      if (processedEventsRef.current.has(eventKey)) {
        return;
      }

      // Mark as processed
      processedEventsRef.current.add(eventKey);

      // Dispatch based on event type
      dispatchEventToGameState(event, dispatch);
    });

    // Clean up old processed events (keep last 100)
    if (processedEventsRef.current.size > 200) {
      const entries = Array.from(processedEventsRef.current);
      processedEventsRef.current = new Set(entries.slice(-100));
    }
  }, [agentState?.pendingEvents, dispatch]);

  // Also sync gameSnapshot when it changes
  useEffect(() => {
    if (agentState?.gameSnapshot) {
      dispatch({ type: "SET_SNAPSHOT", payload: agentState.gameSnapshot });
    }
  }, [agentState?.gameSnapshot, dispatch]);
}

/**
 * Dispatch a game event to the GameStateContext reducer
 */
function dispatchEventToGameState(
  event: GameEventForSync,
  dispatch: ReturnType<typeof useGameState>["dispatch"]
) {
  const { type, payload } = event;

  switch (type) {
    case "CHARACTER_UPDATED":
      if (isCharacterSnapshot(payload)) {
        dispatch({ type: "UPDATE_CHARACTER", payload });
      }
      break;

    case "COMBAT_STARTED":
    case "COMBAT_ENDED":
    case "TURN_ADVANCED":
      if (isCombatSnapshot(payload)) {
        dispatch({ type: "UPDATE_COMBAT", payload });
      }
      break;

    case "TIME_ADVANCED":
      if (isTimeSnapshot(payload)) {
        dispatch({ type: "UPDATE_TIME", payload });
      }
      break;

    case "CLOCK_TICKED":
    case "CLOCK_STARTED":
      if (isClockPayload(payload)) {
        dispatch({
          type: "UPDATE_CLOCK",
          payload: {
            id: payload.clockId,
            name: payload.clockName,
            segments: payload.totalSegments,
            filled: payload.filled,
            type: payload.clockType,
          },
        });
      }
      break;

    case "DAMAGE_TAKEN":
      // Update character HP from damage event
      if (hasDamageTakenPayload(payload)) {
        dispatch({
          type: "UPDATE_CHARACTER_HP",
          payload: {
            characterId: payload.characterId,
            hp: payload.hpRemaining,
          },
        });
      }
      break;

    case "STRESS_CHANGED":
      // Update character stress from stress change event
      if (hasStressChangedPayload(payload)) {
        dispatch({
          type: "UPDATE_CHARACTER_STRESS",
          payload: {
            characterId: payload.characterId,
            stress: payload.newStress,
            maxStress: payload.maxStress,
          },
        });
      }
      break;

    default:
      // Log unhandled events for debugging
      console.log(`[AgentEventConsumer] Unhandled event type: ${type}`, payload);
  }
}

// Type guards for payload validation

function isCharacterSnapshot(payload: unknown): payload is {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  conditions: string[];
  isPlayer: boolean;
  stress?: { current: number; max: number };
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "id" in payload &&
    "name" in payload &&
    "hp" in payload &&
    "maxHp" in payload
  );
}

function isCombatSnapshot(payload: unknown): payload is {
  active: boolean;
  round: number;
  currentTurnId: string | null;
  combatants: Array<{
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    initiative: number;
    isEnemy: boolean;
  }>;
} | null {
  if (payload === null) return true;
  return (
    typeof payload === "object" &&
    payload !== null &&
    "active" in payload &&
    "round" in payload &&
    "combatants" in payload
  );
}

function isTimeSnapshot(payload: unknown): payload is {
  day: number;
  hour: number;
  minute: number;
  formatted: string;
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "day" in payload &&
    "hour" in payload &&
    "minute" in payload &&
    "formatted" in payload
  );
}

function isClockPayload(payload: unknown): payload is {
  clockId: string;
  clockName: string;
  totalSegments: number;
  filled: number;
  clockType: "countdown" | "progress";
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "clockId" in payload &&
    "filled" in payload
  );
}

function hasDamageTakenPayload(payload: unknown): payload is {
  characterId: string;
  hpRemaining: number;
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "characterId" in payload &&
    "hpRemaining" in payload
  );
}

function hasStressChangedPayload(payload: unknown): payload is {
  characterId: string;
  newStress: number;
  maxStress: number;
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "characterId" in payload &&
    "newStress" in payload &&
    "maxStress" in payload
  );
}
