"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useChatStore } from "@/stores/chat-store";
import { ChatSessionList } from "./ChatSessionList";
import { ChatHeader } from "./ChatHeader";

// ---- Message Components ----------------------------------------------------

function UserBubble({ content }: { content: string }) {
  if (!content.trim()) return null;

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-end"
    >
      <div className="max-w-[85%] border-2 border-[var(--primary)]/40 bg-[var(--primary)]/15 rounded-none">
        <div
          className={cn(
            typo.label,
            "px-3 py-1 border-b-2 border-[var(--primary)]/20 tracking-wider text-[var(--primary)]"
          )}
        >
          You
        </div>
        <div className="px-3 py-2">
          <p className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)] whitespace-pre-wrap">
            {content}
          </p>
        </div>
      </div>
    </PixelMotion>
  );
}

function AssistantBubble({ content }: { content: string }) {
  if (!content.trim()) return null;

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-start"
    >
      <div className="max-w-[85%] border-2 border-[var(--accent)]/30 bg-[var(--surface-elevated)] rounded-none">
        <div
          className={cn(
            typo.label,
            "px-3 py-1 border-b-2 border-[var(--accent)]/15 tracking-wider text-[var(--accent)]"
          )}
        >
          Assistant
        </div>
        <div className="px-3 py-2">
          <div className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)] [&_p]:mb-2 [&_p:last-child]:mb-0 [&_strong]:text-[var(--accent)] [&_em]:text-[var(--foreground-secondary)] [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:mb-2 [&_li]:mb-1 [&_h1]:font-pixel [&_h1]:text-[length:var(--typo-title)] [&_h1]:text-[var(--accent)] [&_h1]:mb-2 [&_h2]:font-pixel [&_h2]:text-[length:var(--typo-body)] [&_h2]:text-[var(--accent)] [&_h2]:mb-2 [&_h3]:font-pixel [&_h3]:text-[length:var(--typo-label)] [&_h3]:text-[var(--accent)] [&_h3]:mb-1 [&_code]:bg-[var(--surface)] [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[var(--primary)] [&_code]:text-[length:var(--typo-label)] [&_pre]:bg-[var(--surface)] [&_pre]:p-3 [&_pre]:mb-2 [&_pre]:overflow-x-auto [&_pre]:border-2 [&_pre]:border-[var(--foreground-muted)]/20 [&_blockquote]:border-l-4 [&_blockquote]:border-[var(--accent)]/30 [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-[var(--foreground-secondary)]">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
          </div>
        </div>
      </div>
    </PixelMotion>
  );
}

function TypingIndicator() {
  return (
    <PixelMotion initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start">
      <div className="bg-[var(--surface-elevated)] border-2 border-[var(--accent)]/30 rounded-none px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className={cn(typo.label, "text-[var(--accent)] mr-1")}>AI</span>
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
            style={{ animationDelay: "0ms" }}
          />
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
            style={{ animationDelay: "250ms" }}
          />
          <span
            className="inline-block w-1.5 h-1.5 bg-[var(--accent)] animate-pixel-blink"
            style={{ animationDelay: "500ms" }}
          />
        </div>
      </div>
    </PixelMotion>
  );
}

function ChatEmptyState() {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center">
        <div className={cn(typo.heading, "mb-3")} style={{ color: "var(--accent)" }}>
          Mythx Chat
        </div>
        <p
          className="text-[length:var(--typo-body)] max-w-[300px]"
          style={{ color: "var(--foreground-muted)" }}
        >
          Ask about world-building, rules, NPCs, encounters, or anything TTRPG.
        </p>
      </div>
    </div>
  );
}

// ---- Message Renderer ------------------------------------------------------

function renderMessage(message: UIMessage) {
  if (message.role === "user") {
    const text = message.parts
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join("");
    return <UserBubble key={message.id} content={text} />;
  }

  if (message.role === "assistant") {
    const text = message.parts
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join("");
    if (!text.trim()) return null;
    return <AssistantBubble key={message.id} content={text} />;
  }

  return null;
}

// ---- Transport factory (memoized outside component) ------------------------

const PLAIN_CHAT_TRANSPORT = new DefaultChatTransport({
  api: "/api/plain-chat",
});

// ---- Main Component --------------------------------------------------------

export interface ChatPageProps {
  /** Additional CSS classes */
  className?: string;
}

/**
 * ChatPage - Full chat experience with session management
 *
 * Composition of ChatHeader + ChatSessionList sidebar + Messages + Input.
 * Uses AI SDK's useChat for message management and the Zustand store for
 * session metadata persistence.
 */
export function ChatPage({ className }: ChatPageProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inputValue, setInputValue] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Zustand store
  const {
    sessions,
    currentSessionId,
    createSession,
    deleteSession,
    switchSession,
    updateSessionTitle,
    updateSessionMessageCount,
  } = useChatStore();

  // Ensure there's always a current session
  useEffect(() => {
    if (!currentSessionId && sessions.length === 0) {
      createSession();
    } else if (!currentSessionId && sessions.length > 0) {
      switchSession(sessions[0].id);
    }
  }, [currentSessionId, sessions, createSession, switchSession]);

  // AI SDK chat hook -- keyed by session ID
  const { messages, sendMessage, stop, status, setMessages } = useChat({
    id: currentSessionId ?? "default",
    transport: PLAIN_CHAT_TRANSPORT,
    onError: (err) => {
      console.error("[ChatPage] Error:", err);
    },
  });

  const isStreaming = status === "streaming" || status === "submitted";

  // Auto-scroll on new messages
  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isStreaming, scrollToBottom]);

  // Sync message count to store
  useEffect(() => {
    if (currentSessionId && messages.length > 0) {
      updateSessionMessageCount(currentSessionId, messages.length);
    }
  }, [currentSessionId, messages.length, updateSessionMessageCount]);

  // Auto-title: use first user message as session title
  useEffect(() => {
    if (!currentSessionId) return;
    const session = sessions.find((s) => s.id === currentSessionId);
    if (!session || session.title !== "New Chat") return;

    const firstUserMsg = messages.find((m) => m.role === "user");
    if (firstUserMsg) {
      const text = firstUserMsg.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("");
      if (text.trim()) {
        const title = text.trim().slice(0, 50) + (text.trim().length > 50 ? "\u2026" : "");
        updateSessionTitle(currentSessionId, title);
      }
    }
  }, [currentSessionId, messages, sessions, updateSessionTitle]);

  // Send message handler
  const handleSend = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || isStreaming) return;
      setInputValue("");
      await sendMessage({ text: trimmed });
      inputRef.current?.focus();
    },
    [inputValue, isStreaming, sendMessage]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  // Session management callbacks
  const handleNewChat = useCallback(() => {
    createSession();
  }, [createSession]);

  const handleSwitchSession = useCallback(
    (id: string) => {
      if (id !== currentSessionId) {
        // Clear messages when switching -- AI SDK manages per chat ID
        setMessages([]);
        switchSession(id);
      }
    },
    [currentSessionId, switchSession, setMessages]
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      deleteSession(id);
    },
    [deleteSession]
  );

  const currentSession = sessions.find((s) => s.id === currentSessionId);

  return (
    <div
      className={cn("h-full flex flex-col rounded-none overflow-hidden", className)}
      style={{ background: "var(--background)" }}
    >
      {/* Header */}
      <ChatHeader
        sessionTitle={currentSession?.title !== "New Chat" ? currentSession?.title : undefined}
        isStreaming={isStreaming}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onNewChat={handleNewChat}
      />

      {/* Body: Sidebar + Chat */}
      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        {sidebarOpen && (
          <aside className="w-56 flex-shrink-0">
            <ChatSessionList
              sessions={sessions}
              currentSessionId={currentSessionId}
              onSelectSession={handleSwitchSession}
              onNewChat={handleNewChat}
              onDeleteSession={handleDeleteSession}
              className="h-full"
            />
          </aside>
        )}

        {/* Main chat area */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--surface)]">
          {/* Messages */}
          <ScrollArea ref={scrollRef} variant="pixel" className="flex-1 min-h-0">
            <div className="p-3 space-y-3">
              {messages.length === 0 ? (
                <ChatEmptyState />
              ) : (
                messages.map((msg) => renderMessage(msg))
              )}
              {isStreaming && <TypingIndicator />}
            </div>
          </ScrollArea>

          {/* Input */}
          <form
            onSubmit={handleSend}
            className="flex-shrink-0 p-2 border-t-2"
            style={{ borderColor: "var(--primary)" }}
          >
            <div className="flex gap-2">
              <Input
                ref={inputRef}
                variant="pixel"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={isStreaming ? "Waiting for response..." : "Type a message..."}
                disabled={isStreaming}
                className="flex-1 text-[length:var(--typo-body)]"
              />
              {isStreaming ? (
                <Button type="button" variant="pixel" size="sm" pixelFont onClick={stop}>
                  Stop
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="pixel"
                  size="sm"
                  pixelFont
                  disabled={!inputValue.trim()}
                >
                  Send
                </Button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default ChatPage;
