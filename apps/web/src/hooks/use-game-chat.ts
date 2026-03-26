"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls } from "ai";
import type { ChatStatus, UIMessage } from "ai";
import { useMemo, useEffect, useRef } from "react";

// ============================================================================
// Chat History Persistence (localStorage)
// ============================================================================

const STORAGE_PREFIX = "mythx-chat-";

function saveChatHistory(sessionId: string, messages: UIMessage[]): void {
  try {
    // Only save user + assistant text messages, excluding [SYSTEM:*] commands
    const toSave = messages.filter((m) => {
      if (m.role !== "user" && m.role !== "assistant") return false;
      if (m.role === "user") {
        const text = m.parts?.find(
          (p): p is { type: "text"; text: string } => p.type === "text"
        )?.text;
        if (text?.startsWith("[SYSTEM:")) return false;
      }
      return true;
    });
    localStorage.setItem(STORAGE_PREFIX + sessionId, JSON.stringify(toSave));
  } catch {
    // localStorage full or unavailable — silently ignore
  }
}

function loadChatHistory(sessionId: string): UIMessage[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + sessionId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UIMessage[];
    // Filter out [SYSTEM:*] messages that may have been persisted from older sessions.
    // AI SDK v6 rejects these with a ModelMessage[] schema error.
    return parsed.filter((msg) => {
      if (msg.role === "user") {
        const text = msg.parts?.find(
          (p): p is { type: "text"; text: string } => p.type === "text"
        )?.text;
        if (text?.startsWith("[SYSTEM:")) return false;
      }
      return true;
    });
  } catch {
    return null;
  }
}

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
        // Filter [SYSTEM:*] messages from the messages array before sending to the API.
        // These messages are used internally (auto-start, mode switches) and must not
        // appear in the model message history — AI SDK v6 rejects them with a schema error
        // when consecutive user messages accumulate in the history.
        prepareSendMessagesRequest: ({ messages, body, id, trigger }) => ({
          body: {
            ...(body ?? {}),
            id,
            trigger,
            messages: messages.filter((msg) => {
              if (msg.role === "user") {
                const textPart = msg.parts?.find(
                  (p): p is { type: "text"; text: string } => p.type === "text"
                );
                return !textPart?.text?.startsWith("[SYSTEM:");
              }
              return true;
            }),
          },
        }),
      }),
    [api, sessionId, worldPackId, phase, tone]
  );

  const { messages, sendMessage, stop, status, setMessages, addToolOutput, error } = useChat({
    id: sessionId,
    transport,
    experimental_throttle: 150,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onError: (err) => {
      console.error("[GameChat] Error:", err);
    },
  });

  // Restore chat history from localStorage on mount
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;

    const saved = loadChatHistory(sessionId);
    if (saved && saved.length > 0) {
      setMessages(saved);
    }
  }, [sessionId, setMessages]);

  // Persist messages to localStorage when streaming completes (debounced)
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (messages.length > 0 && status === "ready") {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveChatHistory(sessionId, messages);
      }, 500);
    }
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [status, sessionId]); // Only trigger on status change, not every message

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
