"use client";

import { useAgent } from "@copilotkit/react-core/v2";
import { useCopilotReadable, useCoAgent } from "@copilotkit/react-core";
import { useCallback, useMemo, useRef, useEffect } from "react";
import type { AgentState } from "@rpg-mcp/types";
import { generateUUID } from "@/lib/utils";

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

// No-op function for runAgentWithContext when validation fails
const noop = () => {};

/**
 * Hook to access the RPG agent with proper session binding.
 *
 * This hook wraps the CopilotKit v1.51.3+ agent to inject session/world context
 * into the first message. The LangGraph agent parses this to know which
 * session it's operating on.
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

  // Log only on valid params (avoid logging on every render with error)
  useEffect(() => {
    if (!validationError) {
      console.log("[useRpgAgent] sessionId:", sessionId, "worldId:", worldId);
    }
  }, [sessionId, worldId, validationError]);

  // Provide readable context (call hooks unconditionally)
  useCopilotReadable({
    description: "Current session ID for the game",
    value: sessionId,
  });

  useCopilotReadable({
    description: "Current world pack ID",
    value: worldId,
  });

  // Use the CopilotKit v1.51.3+ v2 agent API
  // IMPORTANT: Must specify agentId to match the agent configured in CopilotKit provider
  const { agent } = useAgent({ agentId: "rpgAgent" });

  // Debug logging
  useEffect(() => {
    console.log("[useRpgAgent] Agent object:", agent);
    console.log("[useRpgAgent] Agent ID:", (agent as any)?.id);
    console.log("[useRpgAgent] Thread ID:", (agent as any)?.threadId);
    console.log("[useRpgAgent] Messages count:", (agent as any)?.messages?.length);
  }, [agent]);

  // Get agent state (currentActivity, gameSnapshot, etc.)
  const { state: agentState } = useCoAgent<AgentState>({
    name: "rpgAgent",
  });

  // Track whether we've injected context for this session
  const contextInjectedRef = useRef<string | null>(null);

  // Check if context message already exists in messages
  const hasContextMessage = useMemo(() => {
    if (!agent) return false;
    return agent.messages.some(
      (msg) =>
        typeof msg.content === "string" &&
        msg.content.startsWith(CONTEXT_MESSAGE_PREFIX)
    );
  }, [agent]);

  // Inject context message on first interaction with this session
  const runAgentWithContext = useCallback(() => {
    if (!agent || validationError) return;

    const contextKey = `${sessionId}:${worldId}`;

    // Only inject if we haven't for this session AND no context message exists
    if (contextInjectedRef.current !== contextKey && !hasContextMessage) {
      console.log("[useRpgAgent] Injecting context message for", contextKey);

      // Add context as a system-style message that the agent will parse
      agent.addMessage({
        id: generateUUID(),
        role: "user" as const,
        content: buildContextMessage(sessionId, worldId),
      });

      contextInjectedRef.current = contextKey;
    }

    // Now run the agent
    agent.runAgent();
  }, [agent, sessionId, worldId, hasContextMessage, validationError]);

  // Return error-shaped result when validation fails, otherwise return normal result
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

  // Return the original agent plus the context-aware run method
  return {
    agent,
    agentState,
    runAgentWithContext,
    sessionId,
    worldId,
    /** Validation error if sessionId or worldId is missing */
    error: null,
  };
}
