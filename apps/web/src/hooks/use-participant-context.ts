"use client";

import { useGameState, type ControlMode } from "@/contexts/GameStateContext";
import { useEffect, useRef } from "react";

/**
 * Debug logging helper - only logs in development mode
 */
const debugLog = (message: string, ...args: unknown[]) => {
  if (process.env.NODE_ENV === "development") {
    console.log(`[useParticipantContext] ${message}`, ...args);
  }
};

/**
 * Serialized participant info for the agent
 */
export interface ParticipantContext {
  participantId: string;
  role: "gm" | "player";
  controlMode: ControlMode;
  characterId?: string;
}

/**
 * Hook to track participant control modes.
 *
 * Previously exposed context to the CopilotKit agent via useCopilotReadable.
 * Now, context is passed via the request body (handled by useGameChat's body param).
 * This hook still tracks mode changes and provides participant data to components.
 *
 * @returns The list of participants and those in assist mode
 */
export function useParticipantContext() {
  const { state } = useGameState();
  const prevModesRef = useRef<Map<string, ControlMode>>(new Map());

  // Serialize participants for the agent
  const participantContexts: ParticipantContext[] = state.participants.map((p) => ({
    participantId: p.participantId,
    role: p.role,
    controlMode: p.controlMode,
    characterId: p.characterId,
  }));

  // Participants currently in assist mode
  const assistModeParticipants = participantContexts.filter((p) => p.controlMode === "assist");

  // Track mode changes and log when someone switches to assist
  useEffect(() => {
    const prevModes = prevModesRef.current;

    // Build set of current participant IDs for pruning stale entries
    const currentParticipantIds = new Set(state.participants.map((p) => p.participantId));

    // Track mode changes for current participants
    for (const participant of state.participants) {
      const prevMode = prevModes.get(participant.participantId);
      const newMode = participant.controlMode;

      if (prevMode !== undefined && prevMode !== newMode) {
        debugLog(`${participant.participantId} mode changed: ${prevMode} → ${newMode}`);

        // When switching TO assist mode, the agent should generate suggestions
        if (newMode === "assist") {
          debugLog(`${participant.participantId} now needs suggestions`);
        }
      }

      prevModes.set(participant.participantId, newMode);
    }

    // Prune stale participant IDs that are no longer in the current state
    for (const prevId of prevModes.keys()) {
      if (!currentParticipantIds.has(prevId)) {
        prevModes.delete(prevId);
        debugLog(`Pruned stale participant: ${prevId}`);
      }
    }
  }, [state.participants]);

  return {
    participants: participantContexts,
    assistModeParticipants,
    hasAssistMode: assistModeParticipants.length > 0,
  };
}
