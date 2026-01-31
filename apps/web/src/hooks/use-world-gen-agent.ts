"use client";

import { useAgent } from "@copilotkit/react-core/v2";
import { useCoAgent } from "@copilotkit/react-core";
import { useCallback, useEffect, useState } from "react";

/**
 * World Generation State from the LangGraph agent
 */
export interface WorldGenState {
  phase: "idle" | "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";
  progress: number;
  sessionId: string | null;
  campaignSeed: string | null;
  worldId: string | null;
  error: string | null;
}

/**
 * Hook to interact with the world generation agent.
 *
 * IMPORTANT: Must be used inside a CopilotKit provider context.
 *
 * @returns Object with agent controls and state
 */
export function useWorldGenAgent() {
  const { agent } = useAgent({ agentId: "worldGenAgent" });

  // Get agent state (phase, progress, error, etc.)
  const { state } = useCoAgent<WorldGenState>({
    name: "worldGenAgent",
  });

  // Log state changes for debugging
  useEffect(() => {
    if (state?.phase) {
      console.log("[useWorldGenAgent] State update:", state.phase, state.progress);
    }
  }, [state?.phase, state?.progress]);

  // Track if we've already started generating to prevent double-clicks
  const [hasStarted, setHasStarted] = useState(false);

  /**
   * Start world generation with the given campaign seed
   */
  const generateWorld = useCallback(
    (campaignSeed: string) => {
      if (!agent) {
        console.error("[useWorldGenAgent] Agent not available");
        return;
      }

      // Prevent double-clicks
      if (hasStarted) {
        console.log("[useWorldGenAgent] Generation already started, ignoring");
        return;
      }

      setHasStarted(true);
      console.log("[useWorldGenAgent] Starting generation:", campaignSeed);

      // Send the generation request
      agent.addMessage({
        id: `gen-${Date.now()}`,
        role: "user" as const,
        content: `Generate a complete world pack from this concept: ${campaignSeed}`,
      });

      agent.runAgent();
    },
    [agent, hasStarted]
  );

  // Derive status from state - treat missing/undefined phase as idle
  const phase = state?.phase;
  const isActivePhase = phase === "seed" || phase === "wave1" || phase === "wave2" || phase === "assembly";

  return {
    /** The underlying agent instance */
    agent,
    /** Current generation state (phase, progress, error) */
    state,
    /** Start world generation with a campaign seed */
    generateWorld,
    /** Whether the agent is currently generating (in an active phase or started) */
    isGenerating: hasStarted || isActivePhase,
    /** Whether generation completed successfully */
    isComplete: phase === "complete",
    /** Whether an error occurred */
    hasError: phase === "error",
  };
}
