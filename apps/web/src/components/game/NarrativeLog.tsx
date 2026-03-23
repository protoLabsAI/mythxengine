"use client";

/**
 * NarrativeLog — Compact scrolling narrative panel for the game view
 *
 * Sits at the bottom of the game view as a slim panel. Shows AI narration
 * (received via EventBus agent channel) and brief player action entries.
 * Input bar for free-text player actions. Scene/combat panels take visual
 * priority — this panel stays compact by default and can be expanded.
 *
 * Event flow:
 * - AI narration: AGENT_NARRATION events on `session:{id}:agent` channel
 * - Player actions: shown immediately when submitted
 */

import React, { useState, useCallback, useEffect, useRef } from "react";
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
  /** Send a player action to the game loop agent */
  sendMessage?: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Whether the agent is currently processing */
  isStreaming?: boolean;
  /** Additional CSS classes */
  className?: string;
}

// ============================================================================
// Component
// ============================================================================

/**
 * NarrativeLog - Slim scrolling log panel at the bottom of the game view.
 *
 * - Compact by default (collapsed height ~10rem)
 * - Expandable to full height via toggle
 * - AI narration entries and player action entries
 * - Auto-scrolls to the latest entry
 */
export function NarrativeLog({
  sessionId,
  sendMessage,
  isStreaming = false,
  className,
}: NarrativeLogProps) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isExpanded, setIsExpanded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { subscribe } = useEventBusContext();

  // Subscribe to AGENT_NARRATION events on the agent channel
  useEffect(() => {
    if (!sessionId) return;
    const channel = `session:${sessionId}:agent`;

    const unsubscribe = subscribe<NarratorPayload>(
      channel,
      (event: BusEvent<NarratorPayload>) => {
        if (event.type !== "AGENT_NARRATION") return;
        const { narrative } = event.payload;
        if (!narrative) return;

        setEntries((prev) => [
          ...prev,
          {
            id: event.id,
            kind: "narration",
            text: narrative,
            timestamp: event.timestamp,
          },
        ]);
      }
    );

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

      // Append player action entry immediately
      const entryId = `player_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setEntries((prev) => [
        ...prev,
        {
          id: entryId,
          kind: "player",
          text: trimmed,
          timestamp: Date.now(),
        },
      ]);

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
      <div className="flex-1 overflow-y-auto min-h-0 px-2 py-1 space-y-1">
        {entries.length === 0 ? (
          <p
            className="font-pixel text-[9px] py-2 text-center"
            style={{ color: "var(--foreground-muted)" }}
          >
            The adventure awaits...
          </p>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className="flex gap-1.5 items-start">
              {entry.kind === "player" && (
                <span
                  className="font-pixel text-[9px] flex-shrink-0 mt-0.5"
                  style={{ color: "var(--primary)" }}
                >
                  &gt;
                </span>
              )}
              <p
                className={cn(
                  "font-pixel text-[9px] leading-relaxed",
                  entry.kind === "narration"
                    ? "text-[var(--foreground)]"
                    : "text-[var(--primary-foreground, var(--foreground))] opacity-80"
                )}
              >
                {entry.text}
              </p>
            </div>
          ))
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
          className="flex-1 text-xs h-7"
        />
        {isStreaming ? (
          <Button type="button" variant="pixel" size="sm" pixelFont className="h-7 text-[9px]">
            ...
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
