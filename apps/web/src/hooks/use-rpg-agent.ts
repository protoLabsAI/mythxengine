"use client";

import { useAgent } from "@copilotkit/react-core/v2";
import { useCopilotReadable, useCoAgent } from "@copilotkit/react-core";
import { useCallback, useMemo, useEffect } from "react";
import type { AgentState } from "@rpg-mcp/types";

// Re-export for convenience
export type { AgentState as RPGAgentState } from "@rpg-mcp/types";

// No-op function for runAgentWithContext when validation fails
const noop = () => {};

/**
 * Hook to access the RPG agent via CopilotKit transport.
 *
 * CopilotKit is used purely as a transport layer - no chat UI.
 * Context (sessionId, worldId) is provided via useCopilotReadable,
 * which the LangGraph agent receives automatically.
 *
 * @param sessionId - The session ID from the URL (required)
 * @param worldId - The world pack ID (required)
 * @returns Object with agent, state, and error if validation fails
 */
export function useRpgAgent(sessionId: string, worldId: string) {
  // Validate params without throwing during render
  const validationError = useMemo(() => {
    if (!sessionId || !worldId) {
      return new Error("[useRpgAgent] sessionId and worldId are required");
    }
    return null;
  }, [sessionId, worldId]);

  // Log only on valid params
  useEffect(() => {
    if (!validationError) {
      console.log("[useRpgAgent] sessionId:", sessionId, "worldId:", worldId);
    }
  }, [sessionId, worldId, validationError]);

  // Provide readable context - the LangGraph agent receives these automatically
  useCopilotReadable({
    description: "Current session ID for the game",
    value: sessionId,
  });

  useCopilotReadable({
    description: "Current world pack ID",
    value: worldId,
  });

  // CopilotKit v2 agent API (transport only)
  const { agent } = useAgent({ agentId: "rpgAgent" });

  // Get agent state (currentActivity, gameSnapshot, etc.)
  const { state: agentState } = useCoAgent<AgentState>({
    name: "rpgAgent",
  });

  // Simple wrapper - just run the agent
  const runAgentWithContext = useCallback(() => {
    if (!agent || validationError) return;
    agent.runAgent();
  }, [agent, validationError]);

  // Return error-shaped result when validation fails
  if (validationError) {
    return {
      agent: null,
      agentState: null,
      runAgentWithContext: noop,
      sessionId,
      worldId,
      error: validationError,
    };
  }

  return {
    agent,
    agentState,
    runAgentWithContext,
    sessionId,
    worldId,
    error: null,
  };
}
