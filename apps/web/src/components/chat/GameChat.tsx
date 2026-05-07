"use client";

import React, { useRef, useEffect, useCallback, useState } from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { TurnIndicator } from "@/components/game/TurnIndicator";
import type { TurnSnapshot } from "@/server/game-loop/turns";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  /** Optional inline component rendered below the message text */
  inlineElement?: React.ReactNode;
  timestamp?: Date;
}

export interface GameChatProps {
  /** Chat messages to display */
  messages: ChatMessage[];
  /** Called when the user submits a message */
  onSend?: (content: string) => void;
  /** Whether the assistant is currently generating */
  isLoading?: boolean;
  /** Placeholder text for the input */
  placeholder?: string;
  /** Initial greeting when no messages */
  initialMessage?: string;
  /** Title shown in the header bar */
  title?: string;
  /** Additional class names */
  className?: string;
  /** Whether the input is disabled (e.g., waiting for interactive action) */
  inputDisabled?: boolean;
  /** Optional status text shown above input (e.g., "The GM contemplates...") */
  statusText?: string;
  /** Turn snapshot for the turn indicator (shown above chat input when turns are active) */
  turnSnapshot?: TurnSnapshot | null;
  /** Local player ID — used to highlight "YOUR TURN" in the turn indicator */
  localPlayerId?: string;
}

// ─── Sub-components ─────────────────────────────────────────────────────────

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  const isSystem = message.role === "system";

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("flex", isUser ? "justify-end" : "justify-start")}
    >
      <div
        className={cn(
          "max-w-[85%] border-2 rounded-none",
          isUser && ["bg-[var(--primary)]/15", "border-[var(--primary)]/40"],
          !isUser && !isSystem && ["bg-[var(--surface-elevated)]", "border-[var(--accent)]/30"],
          isSystem && [
            "bg-[var(--surface)]",
            "border-[var(--foreground-muted)]/20",
            "w-full max-w-full",
          ]
        )}
      >
        {/* Role label */}
        <div
          className={cn(
            "px-3 py-1 border-b-2 font-pixel text-[8px] uppercase tracking-wider",
            isUser && "border-[var(--primary)]/20 text-[var(--primary)]",
            !isUser && !isSystem && "border-[var(--accent)]/15 text-[var(--accent)]",
            isSystem && "border-[var(--foreground-muted)]/10 text-[var(--foreground-muted)]"
          )}
        >
          {isUser ? "You" : isSystem ? "System" : "Game Master"}
        </div>

        {/* Message content */}
        <div className="px-3 py-2">
          <p
            className={cn(
              "text-[length:var(--typo-body)] leading-relaxed whitespace-pre-wrap",
              isSystem
                ? "text-[var(--foreground-muted)] text-[length:var(--typo-label)] italic"
                : "text-[var(--foreground)]"
            )}
          >
            {message.content}
          </p>

          {/* Inline element (game event cards, interactive forms, etc.) */}
          {message.inlineElement && <div className="mt-2">{message.inlineElement}</div>}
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
          <span className="font-pixel text-[8px] uppercase text-[var(--accent)] mr-1">GM</span>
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

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center">
        <div
          className="font-pixel text-[10px] uppercase tracking-wider mb-3"
          style={{ color: "var(--accent)" }}
        >
          ⚔ Adventure Awaits ⚔
        </div>
        <p
          className="text-[length:var(--typo-body)] max-w-[300px]"
          style={{ color: "var(--foreground-muted)" }}
        >
          {message}
        </p>
      </div>
    </div>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function GameChat({
  messages,
  onSend,
  isLoading = false,
  placeholder = "What do you do?",
  initialMessage = "The adventure awaits...",
  title = "Adventure",
  className,
  inputDisabled = false,
  statusText,
  turnSnapshot,
  localPlayerId,
}: GameChatProps) {
  const [inputValue, setInputValue] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // ── Turn-aware input state ──────────────────────────────────────────────
  // When turns are active, derive disabled state and placeholder from snapshot.
  const turnsActive = Boolean(turnSnapshot?.active);
  const isLocalPlayerTurn =
    turnsActive && localPlayerId != null && turnSnapshot?.currentPlayerId === localPlayerId;
  const isOtherPlayerTurn = turnsActive && !isLocalPlayerTurn;

  const turnDisabled = isOtherPlayerTurn;
  const turnPlaceholder = turnsActive
    ? isLocalPlayerTurn
      ? "Your turn — what do you do?"
      : `${turnSnapshot?.currentPlayerName ?? "Other player"}'s turn`
    : null;

  // Merge turn state with explicit inputDisabled prop
  const effectiveDisabled = inputDisabled || turnDisabled;
  const effectivePlaceholder = inputDisabled
    ? "Awaiting response..."
    : (turnPlaceholder ?? placeholder);

  // Auto-scroll to bottom on new messages
  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, scrollToBottom]);

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || !onSend || isLoading || effectiveDisabled) return;
      onSend(trimmed);
      setInputValue("");
      // Refocus input after send
      inputRef.current?.focus();
    },
    [inputValue, onSend, isLoading, effectiveDisabled]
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
        "h-full flex flex-col rounded-none",
        "border-4 border-[var(--primary)]",
        "shadow-pixel-raised",
        className
      )}
      style={{ background: "var(--surface)" }}
    >
      {/* Header */}
      <div
        className="px-4 py-2 border-b-2 flex items-center justify-between flex-shrink-0"
        style={{
          background: "var(--primary)",
          borderColor: "var(--accent)",
        }}
      >
        <h3
          className="font-pixel text-[10px] uppercase tracking-wider"
          style={{ color: "var(--primary-foreground)" }}
        >
          {title}
        </h3>
        {isLoading && (
          <span
            className="font-pixel text-[8px] uppercase animate-pixel-pulse"
            style={{ color: "var(--primary-foreground)" }}
          >
            Thinking...
          </span>
        )}
      </div>

      {/* Messages area */}
      <ScrollArea ref={scrollRef} variant="pixel" className="flex-1 min-h-0">
        <div className="p-3 space-y-3">
          {messages.length === 0 ? (
            <EmptyState message={initialMessage} />
          ) : (
            messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)
          )}
          {isLoading && <TypingIndicator />}
        </div>
      </ScrollArea>

      {/* Status bar */}
      {statusText && (
        <div
          className="px-3 py-1.5 border-t-2 border-[var(--foreground-muted)]/10"
          style={{ background: "var(--surface-elevated)" }}
        >
          <span className="font-pixel text-[8px] text-[var(--foreground-muted)] animate-pixel-pulse">
            {statusText}
          </span>
        </div>
      )}

      {/* Turn indicator — shown above input when turns are active */}
      {turnSnapshot?.active && (
        <div className="flex-shrink-0 px-2 pt-2">
          <TurnIndicator turnSnapshot={turnSnapshot} localPlayerId={localPlayerId} />
        </div>
      )}

      {/* Input area */}
      <form
        onSubmit={handleSubmit}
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
            placeholder={effectivePlaceholder}
            disabled={effectiveDisabled || isLoading}
            className="flex-1 text-[length:var(--typo-body)]"
          />
          <Button
            type="submit"
            variant="pixel"
            size="sm"
            pixelFont
            disabled={!inputValue.trim() || isLoading || effectiveDisabled}
          >
            Act
          </Button>
        </div>
      </form>
    </div>
  );
}

export default GameChat;
