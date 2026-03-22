"use client";

/**
 * NarrativeChat — Narrative-only chat panel for the split-pane game view
 *
 * Renders the story text, interactive UI elements (choices, dialogue, combat),
 * and player input bar. Filters out all system messages and tool call details.
 * Auto-scrolls to bottom on new content.
 *
 * Wrapped in a PixelWindow frame for consistent pixel-art styling.
 */

import React, { useState, useCallback, useRef } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { PixelWindow } from "@/components/fantasy/PixelWindow";
import { GameChatMessages } from "@/components/chat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { filterNarrativeMessages } from "@/utils/messageFilter";
import { cn } from "@/lib/utils";

export interface NarrativeChatProps {
  /** AI SDK messages — will be filtered to remove system messages */
  messages: UIMessage[];
  /** Send a message to the agent */
  sendMessage: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Whether the agent is currently streaming */
  isStreaming: boolean;
  /** Chat status */
  status: ChatStatus;
  /** Stop the current response */
  stop: () => void;
  /** Add tool output for interactive tool calls */
  addToolOutput: (options: { tool: string; toolCallId: string; output: unknown }) => Promise<void>;
  /** Current play mode */
  playMode: "auto" | "interactive";
  /** Toggle play mode callback */
  onTogglePlayMode: () => Promise<void>;
  /** Whether it's the player's combat turn */
  isMyTurn?: boolean;
  /** Additional CSS classes for the outer wrapper */
  className?: string;
}

/**
 * NarrativeChat - Story text + interactive game UI + player input
 *
 * Filters system-level messages so only story narrative, user actions,
 * and interactive elements (dialogue, combat, dice) are shown.
 */
export function NarrativeChat({
  messages,
  sendMessage,
  isStreaming,
  stop,
  addToolOutput,
  playMode,
  onTogglePlayMode,
  isMyTurn = false,
  className,
}: NarrativeChatProps) {
  const [inputValue, setInputValue] = useState("");
  const [inputDisabled, setInputDisabled] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Filter system messages before rendering
  const narrativeMessages = filterNarrativeMessages(messages);

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || isStreaming || inputDisabled) return;
      setInputValue("");
      await sendMessage({ text: trimmed });
      inputRef.current?.focus();
    },
    [inputValue, sendMessage, isStreaming, inputDisabled]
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

  const handleInteractiveStateChange = useCallback((hasActiveInteraction: boolean) => {
    setInputDisabled(hasActiveInteraction);
  }, []);

  // Play mode toggle button for the PixelWindow header
  const headerAction = (
    <button
      type="button"
      onClick={onTogglePlayMode}
      className={cn(
        "font-pixel text-[8px] uppercase px-2 py-0.5 border-2 transition-colors",
        playMode === "auto"
          ? "border-[var(--accent)] text-[var(--primary)] bg-[var(--accent)]/30 hover:bg-[var(--accent)]/20"
          : "border-[var(--primary-foreground)]/40 text-[var(--primary-foreground)]/70 hover:text-[var(--primary-foreground)]"
      )}
      title={playMode === "auto" ? "Switch to interactive mode" : "Switch to auto mode"}
    >
      {playMode === "auto" ? "◉ Auto" : "○ Auto"}
    </button>
  );

  // Streaming indicator in header
  const streamingIndicator = isStreaming ? (
    <span
      className="font-pixel text-[8px] uppercase animate-pixel-pulse mr-2"
      style={{ color: "var(--primary-foreground)" }}
    >
      Thinking...
    </span>
  ) : null;

  const combinedHeaderAction = (
    <div className="flex items-center gap-2 ml-auto">
      {streamingIndicator}
      {headerAction}
    </div>
  );

  return (
    <PixelWindow
      title="Adventure"
      fillContent
      headerAction={combinedHeaderAction}
      className={cn("h-full", className)}
    >
      {/*
       * Inner flex-col wrapper: PixelWindow's content div only adds flex-1 + overflow-hidden
       * when fillContent is true. We need an explicit flex-col container so GameChatMessages
       * (flex-1) and the input form (flex-shrink-0) stack correctly.
       */}
      <div className="flex flex-col h-full">
        {/* Messages area — renders filtered messages with inline tool cards */}
        <GameChatMessages
          messages={narrativeMessages}
          isStreaming={isStreaming}
          addToolOutput={addToolOutput}
          onInteractiveStateChange={handleInteractiveStateChange}
        />

        {/* Input area */}
        <form
          onSubmit={handleSubmit}
          className="flex-shrink-0 pt-2 border-t-2"
          style={{ borderColor: "var(--primary)" }}
        >
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              variant="pixel"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                inputDisabled
                  ? "Awaiting response..."
                  : isMyTurn
                    ? "It's your turn! What do you do?"
                    : "What do you do?"
              }
              disabled={inputDisabled || isStreaming}
              className="flex-1 text-sm"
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
                disabled={!inputValue.trim() || inputDisabled}
              >
                Act
              </Button>
            )}
          </div>
        </form>
      </div>
    </PixelWindow>
  );
}
