"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls } from "ai";
import type { ChatStatus, UIMessage } from "ai";
import { isToolUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";
import { useMemo, useEffect, useRef } from "react";

// ============================================================================
// Chat History Persistence (localStorage + server)
// ============================================================================

const STORAGE_PREFIX = "mythx-chat-";

function filterSavableMessages(messages: UIMessage[]): UIMessage[] {
  return messages.filter((m) => {
    if (m.role !== "user" && m.role !== "assistant") return false;
    if (m.role === "user") {
      const text = m.parts?.find(
        (p): p is { type: "text"; text: string } => p.type === "text"
      )?.text;
      if (text?.startsWith("[SYSTEM:")) return false;
    }
    return true;
  });
}

function saveChatHistory(sessionId: string, messages: UIMessage[]): void {
  try {
    const toSave = filterSavableMessages(messages);
    localStorage.setItem(STORAGE_PREFIX + sessionId, JSON.stringify(toSave));
  } catch {
    // localStorage full or unavailable — silently ignore
  }
}

async function saveChatToServer(sessionId: string, messages: UIMessage[]): Promise<void> {
  try {
    const toSave = filterSavableMessages(messages);
    await fetch(`/api/sessions/${sessionId}/acts/active`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: toSave }),
    });
  } catch {
    // Server unavailable — localStorage fallback handles it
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
  /** API endpoint. The only caller is the Forge (`/api/chat/world-gen`). */
  api: string;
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
  api,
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

  // Restore chat history — try server first, fall back to localStorage
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;

    const restore = async () => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/acts/active`);
        if (res.ok) {
          const data = await res.json();
          const serverMessages = data.act?.messages;
          if (serverMessages && serverMessages.length > 0) {
            setMessages(serverMessages);
            return;
          }
        }
      } catch {
        // Fall through to localStorage
      }

      // Fallback: try localStorage (migration of old sessions)
      const saved = loadChatHistory(sessionId);
      if (saved && saved.length > 0) {
        setMessages(saved);
        // Migrate to server
        saveChatToServer(sessionId, saved).then(() => {
          try {
            localStorage.removeItem(STORAGE_PREFIX + sessionId);
          } catch {
            // ignore
          }
        });
      }
    };
    restore();
  }, [sessionId, setMessages]);

  // Persist messages to both server and localStorage when streaming completes (debounced)
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (messages.length > 0 && status === "ready") {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveChatToServer(sessionId, messages);
        saveChatHistory(sessionId, messages); // localStorage write-through
      }, 500);
    }
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [status, sessionId, messages.length]); // Fires on status change AND when messages are restored/added

  // Keep a ref to the latest messages for use in effects that intentionally omit messages from deps
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // ── Act-breaking: frame_scene detection + automatic heuristics ────────────
  //
  // Acts close when EITHER:
  // 1. The GM calls frame_scene (explicit scene transition)
  // 2. The message count exceeds AUTO_BREAK_THRESHOLD and a natural break point
  //    is detected (combat start/end, location change, time skip, or just
  //    enough accumulated messages to warrant a page break)
  //
  // This prevents infinite single-page sessions when the GM forgets frame_scene.

  const AUTO_BREAK_THRESHOLD = 25;

  // Tool names that signal natural act boundaries
  const ACT_BREAK_TOOLS = new Set(["frame_scene", "start_combat", "end_combat"]);

  // Tools that hint at a location/time change (break only if over threshold)
  const SOFT_BREAK_TOOLS = new Set(["advance_time"]);

  const lastCloseRef = useRef<number>(0);
  useEffect(() => {
    if (status !== "ready") return;
    const currentMessages = messagesRef.current;
    if (currentMessages.length === 0) return;

    // Debounce: don't close within 5s of last close
    const now = Date.now();
    if (now - lastCloseRef.current < 5000) return;

    // Scan the last assistant message for break-triggering tools
    const lastAssistant = [...currentMessages].reverse().find((m) => m.role === "assistant");
    if (!lastAssistant?.parts) return;

    let shouldBreak = false;
    let breakReason = "";

    for (const part of lastAssistant.parts) {
      if (!isToolUIPart(part)) continue;
      const toolName = getToolName(part);

      // Hard break: frame_scene always triggers a page break
      if (toolName === "frame_scene") {
        shouldBreak = true;
        breakReason = "frame_scene";
        break;
      }

      // Hard break: combat start/end (if over threshold)
      if (ACT_BREAK_TOOLS.has(toolName) && currentMessages.length >= AUTO_BREAK_THRESHOLD) {
        shouldBreak = true;
        breakReason = toolName;
        break;
      }

      // Soft break: time advance with large delta (if over threshold)
      if (SOFT_BREAK_TOOLS.has(toolName) && currentMessages.length >= AUTO_BREAK_THRESHOLD) {
        const dynamicPart = part as DynamicToolUIPart;
        const input = (dynamicPart.input ?? {}) as Record<string, unknown>;
        const minutes = typeof input.minutes === "number" ? input.minutes : 0;
        if (minutes >= 30) {
          shouldBreak = true;
          breakReason = `advance_time (${minutes}min)`;
          break;
        }
      }
    }

    // Pure message-count auto-break: if we're way past the threshold and the
    // GM clearly isn't calling frame_scene, break at the next completed turn
    if (!shouldBreak && currentMessages.length >= AUTO_BREAK_THRESHOLD * 1.5) {
      shouldBreak = true;
      breakReason = `message_count (${currentMessages.length})`;
    }

    if (!shouldBreak) return;

    // Split at the message after the one containing the break tool.
    // If that would leave zero messages in the new act, defer — the break
    // will fire on the NEXT completed turn when there's content to carry over.
    const splitIndex = currentMessages.indexOf(lastAssistant) + 1;
    if (splitIndex >= currentMessages.length) return;

    lastCloseRef.current = now;

    const closeAct = async () => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/acts/active/close`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: filterSavableMessages(currentMessages),
            splitIndex,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const newMessages = currentMessages.slice(splitIndex);
          setMessages(newMessages);
          console.log(`[GameChat] Act closed (${breakReason}), now on act ${data.newActNumber}`);
        }
      } catch (err) {
        console.error("[GameChat] Failed to close act:", err);
      }
    };
    closeAct();
  }, [status, sessionId]); // Reads latest messages via messagesRef — dep omission is intentional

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
