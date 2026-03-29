"use client";

/**
 * useMultiplayerChat — read-only chat for joining players
 *
 * Loads messages from the acts system on mount, then subscribes to real-time
 * chat channel events for token streaming and message sync. Does NOT run
 * useChat — no AI connection.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import type { UIMessage } from "ai";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { BusEvent } from "@/server/eventBus/types";

export interface UseMultiplayerChatReturn {
  messages: UIMessage[];
  streamingText: string;
  isStreamingRemote: boolean;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export function useMultiplayerChat(sessionId: string): UseMultiplayerChatReturn {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const [isStreamingRemote, setIsStreamingRemote] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const { subscribe } = useEventBusContext();

  const fetchMessages = useCallback(async () => {
    const thisRequest = ++requestIdRef.current;
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts/active`);
      if (!res.ok) {
        throw new Error(`Failed to fetch messages: ${res.status}`);
      }
      const data = await res.json();
      const serverMessages = data.act?.messages;
      // Only apply if this is still the latest request (prevents stale overwrites)
      // Storage layer types messages as unknown[] — trust the contract that acts store UIMessage[]
      // Only update if we got actual messages — don't flash to empty when
      // the host hasn't saved yet (prevents bouncing between content and empty state)
      if (mountedRef.current && requestIdRef.current === thisRequest) {
        if (serverMessages && serverMessages.length > 0) {
          setMessages(serverMessages as UIMessage[]);
        }
      }
    } catch (err) {
      if (mountedRef.current && requestIdRef.current === thisRequest) {
        setError(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      if (mountedRef.current && requestIdRef.current === thisRequest) {
        setIsLoading(false);
      }
    }
  }, [sessionId]);

  // Reset state and reload when sessionId changes
  useEffect(() => {
    mountedRef.current = true;
    setMessages([]);
    setIsLoading(true);
    setError(null);
    fetchMessages();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchMessages]);

  // Subscribe to real-time chat channel events for streaming and sync
  useEffect(() => {
    const channel = `session:${sessionId}:chat`;
    const unsub = subscribe(channel, (event: BusEvent<unknown>) => {
      if (event.type === "CHAT_STREAM_DELTA") {
        const payload = event.payload as { delta?: string };
        if (payload?.delta) {
          setStreamingText((prev) => prev + payload.delta);
          setIsStreamingRemote(true);
        }
      } else if (event.type === "CHAT_STREAM_COMPLETE") {
        // Clear streaming state but DON'T clear existing messages —
        // the refetch will update them when the host saves.
        // This prevents the flash to empty state between steps.
        setStreamingText("");
        setIsStreamingRemote(false);
        setTimeout(() => {
          if (mountedRef.current) fetchMessages();
        }, 500);
      } else if (event.type === "CHAT_MESSAGES_UPDATED") {
        fetchMessages();
      }
    });
    return unsub;
  }, [sessionId, subscribe, fetchMessages]);

  // Poll when messages are empty — the host's save is debounced so
  // the act may be empty when the joiner first loads.
  // Increased interval from 2s to 10s now that real-time events handle sync.
  useEffect(() => {
    if (messages.length > 0 || isLoading) return;

    const interval = setInterval(() => {
      fetchMessages();
    }, 10000); // Poll every 10s as fallback when WebSocket disconnects

    return () => clearInterval(interval);
  }, [messages.length, isLoading, fetchMessages]);

  return { messages, streamingText, isStreamingRemote, isLoading, error, refetch: fetchMessages };
}
