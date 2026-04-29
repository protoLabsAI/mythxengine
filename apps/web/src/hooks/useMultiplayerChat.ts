"use client";

/**
 * useMultiplayerChat — read-only chat state for joining players
 *
 * Uses a reducer-based state machine with three phases:
 *   idle → streaming → draining → idle
 *
 * - idle: showing persisted messages, no active stream
 * - streaming: accumulating parts (text + tool invocations) from WS events
 * - draining: stream finished, parts stay visible until host saves and
 *   fetchMessages replaces them — prevents the flash-to-empty gap
 *
 * All transitions live in the reducer. Effects are declarative (react to
 * phase, don't imperatively schedule). No refs for flow control.
 */

import { useReducer, useEffect, useCallback } from "react";
import type { UIMessage } from "ai";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { BusEvent } from "@/server/eventBus/types";

// ── Types ───────────────────────────────────────────────────────────────────

type MessagePart = UIMessage["parts"][number];
type StreamPhase = "idle" | "streaming" | "draining";

interface ChatState {
  messages: UIMessage[];
  parts: MessagePart[];
  phase: StreamPhase;
  isLoading: boolean;
  error: Error | null;
}

type ChatAction =
  | { type: "TEXT_DELTA"; delta: string }
  | { type: "TOOL_CALL"; toolCallId: string; toolName: string; input: unknown }
  | { type: "TOOL_RESULT"; toolCallId: string; output: unknown }
  | { type: "STREAM_DONE" }
  | { type: "MESSAGES_LOADED"; messages: UIMessage[] }
  | { type: "FETCH_ERROR"; error: Error }
  | { type: "RESET" };

export interface UseMultiplayerChatReturn {
  messages: UIMessage[];
  streamingParts: MessagePart[];
  isStreamingRemote: boolean;
  isLoading: boolean;
  error: Error | null;
  /** Re-fetch messages for the active act */
  refetch: () => Promise<void>;
}

// ── Reducer ─────────────────────────────────────────────────────────────────

const INITIAL_STATE: ChatState = {
  messages: [],
  parts: [],
  phase: "idle",
  isLoading: true,
  error: null,
};

function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "TEXT_DELTA": {
      const parts = [...state.parts];
      const last = parts[parts.length - 1];
      if (last?.type === "text") {
        parts[parts.length - 1] = { type: "text", text: last.text + action.delta };
      } else {
        parts.push({ type: "text" as const, text: action.delta });
      }
      return { ...state, parts, phase: "streaming" };
    }

    case "TOOL_CALL":
      return {
        ...state,
        phase: "streaming",
        parts: [
          ...state.parts,
          // Cast through unknown — DynamicToolUIPart is a discriminated union
          // and constructing it directly doesn't satisfy all variants
          {
            type: "dynamic-tool" as const,
            toolCallId: action.toolCallId,
            toolName: action.toolName,
            input: action.input,
            state: "input-available" as const,
          } as unknown as MessagePart,
        ],
      };

    case "TOOL_RESULT":
      return {
        ...state,
        parts: state.parts.map((p) => {
          if (p.type !== "dynamic-tool") return p;
          const dyn = p as { type: "dynamic-tool"; toolCallId: string };
          if (dyn.toolCallId !== action.toolCallId) return p;
          // Cast through unknown — the discriminated union doesn't allow
          // spreading across state variants directly
          return {
            ...p,
            state: "output-available" as const,
            output: action.output,
          } as unknown as MessagePart;
        }),
      };

    case "STREAM_DONE":
      // Keep parts visible — transition to draining, not idle
      return { ...state, phase: "draining" };

    case "MESSAGES_LOADED": {
      if (action.messages.length === 0) {
        // Don't overwrite existing messages with an empty fetch
        return { ...state, isLoading: false };
      }
      // If draining, the saved messages now include the streamed content — safe to clear
      const wasDraining = state.phase === "draining";
      return {
        ...state,
        messages: action.messages,
        parts: wasDraining ? [] : state.parts,
        phase: wasDraining ? "idle" : state.phase,
        isLoading: false,
        error: null,
      };
    }

    case "FETCH_ERROR":
      return { ...state, error: action.error, isLoading: false };

    case "RESET":
      return INITIAL_STATE;
  }
}

// ── Hook ────────────────────────────────────────────────────────────────────

export function useMultiplayerChat(sessionId: string): UseMultiplayerChatReturn {
  const [state, dispatch] = useReducer(chatReducer, INITIAL_STATE);
  const { subscribe } = useEventBusContext();

  const fetchMessages = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/acts/active`, { signal });
        if (!res.ok) throw new Error(`Failed to fetch messages: ${res.status}`);
        const data = await res.json();
        const messages: UIMessage[] = data.act?.messages ?? [];
        dispatch({ type: "MESSAGES_LOADED", messages });
        return messages;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return null;
        dispatch({
          type: "FETCH_ERROR",
          error: err instanceof Error ? err : new Error(String(err)),
        });
        return null;
      }
    },
    [sessionId]
  );

  // Initial load (re-runs on sessionId change via fetchMessages identity)
  useEffect(() => {
    dispatch({ type: "RESET" });
    const controller = new AbortController();
    fetchMessages(controller.signal);
    return () => controller.abort();
  }, [fetchMessages]);

  // WebSocket subscription — dispatches actions, no local logic.
  useEffect(() => {
    const channel = `session:${sessionId}:chat`;
    const unsub = subscribe(channel, (event: BusEvent<unknown>) => {
      switch (event.type) {
        case "CHAT_STREAM_DELTA": {
          const p = event.payload as { delta?: string };
          if (p?.delta) dispatch({ type: "TEXT_DELTA", delta: p.delta });
          break;
        }
        case "CHAT_STREAM_TOOL_CALL": {
          const p = event.payload as { toolCallId: string; toolName: string; args: unknown };
          dispatch({
            type: "TOOL_CALL",
            toolCallId: p.toolCallId,
            toolName: p.toolName,
            input: p.args,
          });
          break;
        }
        case "CHAT_STREAM_TOOL_RESULT": {
          const p = event.payload as { toolCallId: string; result: unknown };
          dispatch({ type: "TOOL_RESULT", toolCallId: p.toolCallId, output: p.result });
          break;
        }
        case "CHAT_STREAM_COMPLETE":
          dispatch({ type: "STREAM_DONE" });
          break;
        case "CHAT_MESSAGES_UPDATED":
          fetchMessages();
          break;
      }
    });
    return unsub;
  }, [sessionId, subscribe, fetchMessages]);

  // Draining safety net — if CHAT_MESSAGES_UPDATED is missed (WS blip),
  // fetch after 3s so we don't stay in draining forever.
  useEffect(() => {
    if (state.phase !== "draining") return;
    const controller = new AbortController();
    const timer = setTimeout(() => fetchMessages(controller.signal), 3000);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [state.phase, fetchMessages]);

  // Fallback poll when idle with no messages (host save may have been missed)
  useEffect(() => {
    if (state.messages.length > 0 || state.isLoading || state.phase !== "idle") return;
    const controller = new AbortController();
    const interval = setInterval(() => fetchMessages(controller.signal), 10000);
    return () => {
      clearInterval(interval);
      controller.abort();
    };
  }, [state.messages.length, state.isLoading, state.phase, fetchMessages]);

  // Wrap fetchMessages to match the public Promise<void> signature
  const refetch = useCallback(() => fetchMessages().then(() => undefined), [fetchMessages]);

  return {
    messages: state.messages,
    streamingParts: state.parts,
    isStreamingRemote: state.phase !== "idle",
    isLoading: state.isLoading,
    error: state.error,
    refetch,
  };
}
