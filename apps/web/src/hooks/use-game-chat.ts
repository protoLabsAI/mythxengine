"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls } from "ai";
import type { ChatStatus, UIMessage } from "ai";
import { useMemo } from "react";

/**
 * Options for the useGameChat hook
 */
export interface UseGameChatOptions {
  /** Session ID for the game session */
  sessionId: string;
  /** World pack ID to load */
  worldPackId?: string;
  /** Current game phase (e.g., "exploration", "combat") */
  phase?: string;
  /** Narrative tone override */
  tone?: string;
  /** API endpoint (defaults to '/api/chat') */
  api?: string;
}

/**
 * Return type for the useGameChat hook
 */
export interface UseGameChatReturn {
  /** All chat messages */
  messages: UIMessage[];
  /** Send a message to the agent */
  sendMessage: (
    message?:
      | { text: string; messageId?: string }
      | { parts: Array<{ type: string; [key: string]: unknown }>; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Stop the current streaming response */
  stop: () => void;
  /** Whether the agent is currently streaming or processing */
  isStreaming: boolean;
  /** Current chat status: 'submitted' | 'streaming' | 'ready' | 'error' */
  status: ChatStatus;
  /** Update messages locally */
  setMessages: (messages: UIMessage[] | ((messages: UIMessage[]) => UIMessage[])) => void;
  /** Add a tool output for a pending tool call */
  addToolOutput: (options: { tool: string; toolCallId: string; output: unknown }) => Promise<void>;
  /** Current error, if any */
  error: Error | undefined;
}

/**
 * Hook that wraps AI SDK's useChat with game-specific configuration.
 *
 * Provides:
 * - Automatic tool call loop via sendAutomaticallyWhen
 * - Session context passed via request body
 * - Streaming status helpers
 *
 * The API endpoint receives { sessionId, worldPackId, phase, tone }
 * in the request body alongside the messages.
 */
export function useGameChat({
  sessionId,
  worldPackId,
  phase,
  tone,
  api = "/api/chat",
}: UseGameChatOptions): UseGameChatReturn {
  // Create transport with body params - memoized to avoid re-creating on every render
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api,
        body: { sessionId, worldPackId, phase, tone },
      }),
    [api, sessionId, worldPackId, phase, tone]
  );

  const { messages, sendMessage, stop, status, setMessages, addToolOutput, error } = useChat({
    id: sessionId,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onError: (err) => {
      console.error("[GameChat] Error:", err);
    },
  });

  const isStreaming = status === "streaming" || status === "submitted";

  return {
    messages,
    sendMessage: sendMessage as UseGameChatReturn["sendMessage"],
    stop,
    isStreaming,
    status,
    setMessages,
    addToolOutput: addToolOutput as UseGameChatReturn["addToolOutput"],
    error,
  };
}
