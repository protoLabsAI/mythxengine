"use client";

import { useAgent } from "@copilotkit/react-core/v2";
import { useCopilotReadable, useCoAgent } from "@copilotkit/react-core";
import { useCallback, useMemo, useRef } from "react";
import type { AgentState } from "@rpg-mcp/types";

// Re-export for convenience
export type { AgentState as RPGAgentState } from "@rpg-mcp/types";

/**
 * System context message format for the agent.
 * This is parsed by the LangGraph agent to extract session/world IDs.
 */
const CONTEXT_MESSAGE_PREFIX = "[SYSTEM:CONTEXT]";

function buildContextMessage(sessionId: string, worldId: string): string {
  return `${CONTEXT_MESSAGE_PREFIX} sessionId=${sessionId} worldPackId=${worldId}`;
}

/**
 * Hook to access the RPG agent with proper session binding.
 *
 * This hook wraps the CopilotKit agent to inject session/world context
 * into the first message. The LangGraph agent parses this to know which
 * session it's operating on.
 *
 * @param sessionId - The session ID from the URL (required)
 * @param worldId - The world pack ID (required)
 * @throws Error if sessionId or worldId is missing
 */
export function useRpgAgent(sessionId: string, worldId: string) {
  // Fail early if required params are missing
  if (!sessionId) {
    throw new Error("[useRpgAgent] sessionId is required");
  }
  if (!worldId) {
    throw new Error("[useRpgAgent] worldId is required");
  }

  console.log("[useRpgAgent] sessionId:", sessionId, "worldId:", worldId);

  // Still provide readable context as backup
  useCopilotReadable({
    description: "Current session ID for the game",
    value: sessionId,
  });

  useCopilotReadable({
    description: "Current world pack ID",
    value: worldId,
  });

  const { agent } = useAgent({ agentId: "rpgAgent" });

  // Get agent state (currentActivity, gameSnapshot, etc.)
  const { state: agentState } = useCoAgent<AgentState>({
    name: "rpgAgent",
  });

  // Track whether we've injected context for this session
  const contextInjectedRef = useRef<string | null>(null);

  // Check if context message already exists in messages
  const hasContextMessage = useMemo(() => {
    return agent.messages.some(
      (msg) =>
        typeof msg.content === "string" &&
        msg.content.startsWith(CONTEXT_MESSAGE_PREFIX)
    );
  }, [agent.messages]);

  // Inject context message on first interaction with this session
  const runAgentWithContext = useCallback(() => {
    const contextKey = `${sessionId}:${worldId}`;

    // Only inject if we haven't for this session AND no context message exists
    if (contextInjectedRef.current !== contextKey && !hasContextMessage) {
      console.log("[useRpgAgent] Injecting context message for", contextKey);

      // Add context as a system-style message that the agent will parse
      agent.addMessage({
        id: `context-${Date.now()}`,
        role: "user" as const,
        content: buildContextMessage(sessionId, worldId),
      });

      contextInjectedRef.current = contextKey;
    }

    // Now run the agent
    agent.runAgent();
  }, [agent, sessionId, worldId, hasContextMessage]);

  // Return the original agent plus the context-aware run method
  // The agent object is returned as-is to preserve all methods (subscribe, etc.)
  return {
    agent,
    agentState,
    runAgentWithContext,
    sessionId,
    worldId,
  };
}
