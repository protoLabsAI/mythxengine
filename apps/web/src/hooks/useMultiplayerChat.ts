"use client";

/**
 * useMultiplayerChat — read-only chat for joining players
 *
 * Loads messages from the acts system on mount, then exposes a `refetch`
 * function that can be triggered by CHAT_MESSAGES_UPDATED WebSocket events
 * for real-time sync. Does NOT run useChat — no AI connection.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import type { UIMessage } from "ai";

export interface UseMultiplayerChatReturn {
  messages: UIMessage[];
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export function useMultiplayerChat(sessionId: string): UseMultiplayerChatReturn {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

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
      if (mountedRef.current && requestIdRef.current === thisRequest) {
        setMessages(serverMessages ? (serverMessages as UIMessage[]) : []);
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

  // Poll when messages are empty — the host's save is debounced so
  // the act may be empty when the joiner first loads
  useEffect(() => {
    if (messages.length > 0 || isLoading) return;

    const interval = setInterval(() => {
      fetchMessages();
    }, 2000); // Poll every 2s until messages appear

    return () => clearInterval(interval);
  }, [messages.length, isLoading, fetchMessages]);

  return { messages, isLoading, error, refetch: fetchMessages };
}
