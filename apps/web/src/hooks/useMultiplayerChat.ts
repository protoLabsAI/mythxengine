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

  const fetchMessages = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts/active`);
      if (res.ok) {
        const data = await res.json();
        const serverMessages = data.act?.messages;
        if (serverMessages && mountedRef.current) {
          setMessages(serverMessages);
        }
      }
    } catch {
      // non-fatal
    } finally {
      if (mountedRef.current) setIsLoading(false);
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
