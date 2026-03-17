"use client";

import { useCallback, useMemo } from "react";
import { useGameChat, type UseGameChatReturn } from "./use-game-chat";

// Re-export for convenience
export type { AgentState as RPGAgentState } from "@rpg-mcp/types";

/**
 * Return type for useRpgAgent hook
 */
export interface UseRpgAgentReturn {
  /** Send a text message to the agent */
  sendMessage: UseGameChatReturn["sendMessage"];
  /** All chat messages */
  messages: UseGameChatReturn["messages"];
  /** Whether the agent is streaming */
  isStreaming: boolean;
  /** Current chat status */
  status: UseGameChatReturn["status"];
  /** Stop the current response */
  stop: UseGameChatReturn["stop"];
  /** Set messages locally */
  setMessages: UseGameChatReturn["setMessages"];
  /** Add tool output for pending tool call */
  addToolOutput: UseGameChatReturn["addToolOutput"];
  /** Session ID */
  sessionId: string;
  /** World ID */
  worldId: string;
  /** Validation error, if any */
  error: Error | null;
}

/**
 * Hook to access the RPG agent via AI SDK transport.
 *
 * Replaces the CopilotKit-based agent hook. Uses useGameChat internally,
 * which connects to /api/chat with session context in the request body.
 *
 * @param sessionId - The session ID from the URL (required)
 * @param worldId - The world pack ID (required)
 * @returns Object with chat helpers and error if validation fails
 */
export function useRpgAgent(sessionId: string, worldId: string): UseRpgAgentReturn {
  // Validate params without throwing during render
  const validationError = useMemo(() => {
    if (!sessionId || !worldId) {
      return new Error("[useRpgAgent] sessionId and worldId are required");
    }
    return null;
  }, [sessionId, worldId]);

  const chat = useGameChat({
    sessionId,
    worldPackId: worldId,
  });

  return {
    sendMessage: chat.sendMessage,
    messages: chat.messages,
    isStreaming: chat.isStreaming,
    status: chat.status,
    stop: chat.stop,
    setMessages: chat.setMessages,
    addToolOutput: chat.addToolOutput,
    sessionId,
    worldId,
    error: validationError ?? (chat.error ? chat.error : null),
  };
}
