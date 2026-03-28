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
  refetch: () => Promise<void>;
}

export function useMultiplayerChat(sessionId: string): UseMultiplayerChatReturn {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const fetchMessages = useCallback(async () => {
    const thisRequest = ++requestIdRef.current;
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts/active`);
      if (res.ok) {
        const data = await res.json();
        const serverMessages = data.act?.messages;
        // Only apply if this is still the latest request (prevents stale overwrites)
        // Storage layer types messages as unknown[] — trust the contract that acts store UIMessage[]
        if (serverMessages && mountedRef.current && requestIdRef.current === thisRequest) {
          setMessages(serverMessages as UIMessage[]);
        }
      }
    } catch {
      // non-fatal
    } finally {
      if (mountedRef.current && requestIdRef.current === thisRequest) {
        setIsLoading(false);
      }
    }
  }, [sessionId]);

  // Load on mount
  useEffect(() => {
    mountedRef.current = true;
    fetchMessages();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchMessages]);

  return { messages, isLoading, refetch: fetchMessages };
}
