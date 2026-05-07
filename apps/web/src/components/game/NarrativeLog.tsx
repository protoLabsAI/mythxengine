"use client";

/**
 * NarrativeLog — Scrolling narrative panel for the game view
 *
 * Sits at the bottom of the game view. Shows narrative from two sources:
 * 1. AI chat messages (from useChat/messages) — current primary transport
 * 2. EventBus AGENT_NARRATION events — future game loop transport
 *
 * Player actions submitted here go through sendMessage (useChat).
 * Compact by default, expandable via toggle.
 */

import React, { useState, useCallback, useEffect, useRef, useMemo } from "react";
import type { UIMessage } from "ai";
import { isTextUIPart } from "ai";
import ReactMarkdown from "react-markdown";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { BusEvent } from "@/server/eventBus/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// ============================================================================
// Types
// ============================================================================

interface NarratorPayload {
  narrative: string;
  triggeredBy: string;
}

type LogEntryKind = "narration" | "player";

interface LogEntry {
  id: string;
  kind: LogEntryKind;
  text: string;
  timestamp: number;
}

// ============================================================================
// Props
// ============================================================================

export interface NarrativeLogProps {
  /** Session ID — used to subscribe to the agent channel */
  sessionId: string;
  /** AI SDK messages — narrative text extracted from assistant messages */
  messages?: UIMessage[];
  /** Send a player action to the game loop agent */
  sendMessage?: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Whether the agent is currently processing */
  isStreaming?: boolean;
  /** Stop the current response */
  stop?: () => void;
  /** Additional CSS classes */
  className?: string;
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Extract narrative entries from AI SDK messages.
 * Pulls text parts from assistant messages, skipping system prefixes.
 */
function extractEntriesFromMessages(messages: UIMessage[]): LogEntry[] {
  const entries: LogEntry[] = [];

  for (const msg of messages) {
    // Extract text from parts (AI SDK v6 — no msg.content)
    const textParts = msg.parts.filter(isTextUIPart);
    const text = textParts.map((p) => p.text).join("");

    if (msg.role === "user") {
      // Show user messages as player actions (skip system commands)
      if (text && !text.startsWith("[SYSTEM:")) {
        entries.push({
          id: `player_${msg.id}`,
          kind: "player",
          text,
          timestamp: Date.now(),
        });
      }
    } else if (msg.role === "assistant") {
      if (text.trim()) {
        entries.push({
          id: `narration_${msg.id}`,
          kind: "narration",
          text: text.trim(),
          timestamp: Date.now(),
        });
      }
    }
  }

  return entries;
}

// ============================================================================
// Markdown style classes — matches AssistantTextBubble from GameChatMessages
// ============================================================================

const markdownStyles = cn(
  "text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)]",
  "[&_p]:mb-2 [&_p:last-child]:mb-0",
  "[&_strong]:text-[var(--accent)]",
  "[&_em]:text-[var(--foreground-secondary)]",
  "[&_h1]:text-[length:var(--typo-title)] [&_h1]:font-pixel [&_h1]:text-[var(--accent)] [&_h1]:mb-2",
  "[&_h2]:text-[length:var(--typo-body)] [&_h2]:font-pixel [&_h2]:text-[var(--accent)] [&_h2]:mb-1",
  "[&_h3]:text-[length:var(--typo-label)] [&_h3]:font-pixel [&_h3]:text-[var(--accent)]",
  "[&_hr]:border-[var(--primary)]/30 [&_hr]:my-3",
  "[&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_li]:mb-1",
  "[&_blockquote]:border-l-2 [&_blockquote]:border-[var(--accent)]/40 [&_blockquote]:pl-3 [&_blockquote]:italic",
  "[&_code]:bg-[var(--surface)]/50 [&_code]:px-1 [&_code]:font-pixel [&_code]:text-[10px]"
);

// ============================================================================
// Entry Bubbles
// ============================================================================

function NarrationBubble({ text }: { text: string }) {
  return (
    <div className="border-2 border-[var(--accent)]/30 bg-[var(--surface-elevated)] rounded-none">
      <div className="px-3 py-1 border-b-2 border-[var(--accent)]/15 font-pixel text-[8px] uppercase tracking-wider text-[var(--accent)]">
        Game Master
      </div>
      <div className={cn("px-3 py-2", markdownStyles)}>
        <ReactMarkdown>{text}</ReactMarkdown>
      </div>
    </div>
  );
}

function PlayerBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] border-2 border-[var(--primary)]/40 bg-[var(--primary)]/10 rounded-none">
        <div className="px-3 py-2">
          <p className="text-[length:var(--typo-body)] leading-relaxed text-[var(--foreground)] whitespace-pre-wrap">
            {text}
          </p>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Component
// ============================================================================

/**
 * NarrativeLog - Scrolling log panel at the bottom of the game view.
 *
 * - Compact by default (collapsed height ~10rem)
 * - Expandable to full height via toggle
 * - Shows AI narrative as styled bubbles with markdown
 * - Shows player actions as right-aligned bubbles
 * - Auto-scrolls to the latest entry
 */
export function NarrativeLog({
  sessionId,
  messages = [],
  sendMessage,
  isStreaming = false,
  stop,
  className,
}: NarrativeLogProps) {
  const [busEntries, setBusEntries] = useState<LogEntry[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isExpanded, setIsExpanded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { subscribe } = useEventBusContext();

  // Derive entries from chat messages
  const chatEntries = useMemo(() => extractEntriesFromMessages(messages), [messages]);

  // Merge chat entries with EventBus entries, deduplicating by id
  const entries = useMemo(() => {
    if (busEntries.length === 0) return chatEntries;
    if (chatEntries.length === 0) return busEntries;

    const chatIds = new Set(chatEntries.map((e) => e.id));
    const uniqueBusEntries = busEntries.filter((e) => !chatIds.has(e.id));
    return [...chatEntries, ...uniqueBusEntries];
  }, [chatEntries, busEntries]);

  // Subscribe to AGENT_NARRATION events on the agent channel
  // (for when game loop narrator is active instead of chat)
  useEffect(() => {
    if (!sessionId) return;
    const channel = `session:${sessionId}:agent`;

    const unsubscribe = subscribe<NarratorPayload>(channel, (event: BusEvent<NarratorPayload>) => {
      if (event.type !== "AGENT_NARRATION") return;
      const { narrative } = event.payload;
      if (!narrative) return;

      setBusEntries((prev) => [
        ...prev,
        {
          id: event.id,
          kind: "narration",
          text: narrative,
          timestamp: event.timestamp,
        },
      ]);
    });

    return unsubscribe;
  }, [sessionId, subscribe]);

  // Auto-scroll to latest entry
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries.length]);

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || isStreaming) return;

      setInputValue("");
      await sendMessage?.({ text: trimmed });
      inputRef.current?.focus();
    },
    [inputValue, isStreaming, sendMessage]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit]
  );

  return (
    <div
      className={cn(
        "flex flex-col border-t-2 bg-[var(--surface)]",
        "transition-all duration-200",
        isExpanded ? "flex-1" : "h-40",
        className
      )}
      style={{ borderColor: "var(--primary)" }}
    >
      {/* Header bar */}
      <div
        className="flex items-center justify-between px-2 py-1 flex-shrink-0 border-b"
        style={{
          borderColor: "var(--foreground-muted, rgba(255,255,255,0.1))",
          background: "var(--surface-raised, var(--surface))",
        }}
      >
        <span
          className="font-pixel text-[9px] uppercase tracking-wider"
          style={{ color: "var(--foreground-muted)" }}
        >
          Narrative
        </span>

        <div className="flex items-center gap-2">
          {isStreaming && (
            <span
              className="font-pixel text-[8px] uppercase animate-pixel-pulse"
              style={{ color: "var(--primary-foreground)" }}
            >
              Thinking...
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="font-pixel text-[8px] uppercase px-1.5 py-0.5 border hover:opacity-80 transition-opacity"
            style={{
              borderColor: "var(--foreground-muted, rgba(255,255,255,0.3))",
              color: "var(--foreground-muted)",
            }}
            title={isExpanded ? "Collapse narrative log" : "Expand narrative log"}
            aria-label={isExpanded ? "Collapse narrative log" : "Expand narrative log"}
          >
            {isExpanded ? "▼" : "▲"}
          </button>
        </div>
      </div>

      {/* Scrolling log */}
      <div className="flex-1 overflow-y-auto min-h-0 px-3 py-2 space-y-3">
        {entries.length === 0 ? (
          <p
            className="font-pixel text-[9px] py-2 text-center"
            style={{ color: "var(--foreground-muted)" }}
          >
            The adventure awaits...
          </p>
        ) : (
          entries.map((entry) =>
            entry.kind === "narration" ? (
              <NarrationBubble key={entry.id} text={entry.text} />
            ) : (
              <PlayerBubble key={entry.id} text={entry.text} />
            )
          )
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <form
        onSubmit={handleSubmit}
        className="flex-shrink-0 flex gap-1.5 px-2 py-1.5 border-t"
        style={{ borderColor: "var(--foreground-muted, rgba(255,255,255,0.1))" }}
      >
        <Input
          ref={inputRef}
          variant="pixel"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="What do you do?"
          disabled={isStreaming}
          className="flex-1 text-[length:var(--typo-label)] h-7"
        />
        {isStreaming ? (
          <Button
            type="button"
            variant="pixel"
            size="sm"
            pixelFont
            className="h-7 text-[9px]"
            onClick={stop}
            title="Stop generation"
          >
            Stop
          </Button>
        ) : (
          <Button
            type="submit"
            variant="pixel"
            size="sm"
            pixelFont
            disabled={!inputValue.trim()}
            className="h-7 text-[9px]"
          >
            Act
          </Button>
        )}
      </form>
    </div>
  );
}
