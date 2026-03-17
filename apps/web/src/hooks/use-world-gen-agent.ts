"use client";

import { useCallback, useEffect, useState } from "react";
import { useGameChat } from "./use-game-chat";

/**
 * World Generation State derived from chat status
 */
export interface WorldGenState {
  phase: "idle" | "generating" | "complete" | "error";
  progress: number;
  worldId: string | null;
  error: string | null;
}

/**
 * Hook to interact with the world generation agent.
 *
 * Uses useGameChat with the world-gen API endpoint. The server-side
 * route handles the multi-phase generation pipeline.
 *
 * @returns Object with agent controls and state
 */
export function useWorldGenAgent() {
  const chat = useGameChat({
    sessionId: "world-gen",
    api: "/api/chat/world-gen",
  });

  // Track if we've already started generating to prevent double-clicks
  const [hasStarted, setHasStarted] = useState(false);

  // Derive state from chat status
  const [state, setState] = useState<WorldGenState>({
    phase: "idle",
    progress: 0,
    worldId: null,
    error: null,
  });

  // Update state based on chat status
  useEffect(() => {
    if (chat.error) {
      setState((prev) => ({ ...prev, phase: "error", error: chat.error!.message }));
    } else if (chat.isStreaming && hasStarted) {
      setState((prev) => ({ ...prev, phase: "generating" }));
    }
  }, [chat.isStreaming, chat.error, hasStarted]);

  // Log state changes for debugging
  useEffect(() => {
    if (state.phase !== "idle") {
      console.log("[useWorldGenAgent] State update:", state.phase, state.progress);
    }
  }, [state.phase, state.progress]);

  /**
   * Start world generation with the given campaign seed
   */
  const generateWorld = useCallback(
    (campaignSeed: string) => {
      // Prevent double-clicks
      if (hasStarted) {
        console.log("[useWorldGenAgent] Generation already started, ignoring");
        return;
      }

      setHasStarted(true);
      console.log("[useWorldGenAgent] Starting generation:", campaignSeed);

      // Send the generation request via chat
      chat.sendMessage({
        text: `Generate a complete world pack from this concept: ${campaignSeed}`,
      });
    },
    [chat.sendMessage, hasStarted]
  );

  return {
    /** Current generation state (phase, progress, error) */
    state,
    /** Start world generation with a campaign seed */
    generateWorld,
    /** Whether the agent is currently generating */
    isGenerating: hasStarted && chat.isStreaming,
    /** Whether generation completed successfully */
    isComplete: state.phase === "complete",
    /** Whether an error occurred */
    hasError: state.phase === "error",
    /** All chat messages from the generation */
    messages: chat.messages,
  };
}
