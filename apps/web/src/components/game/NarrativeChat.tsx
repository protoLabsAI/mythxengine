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
import { isToolUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";
import { GameChatMessages } from "@/components/chat";
import { ActSummaryCard } from "@/components/chat/ActSummaryCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { filterNarrativeMessages } from "@/utils/messageFilter";
import { useActHistory } from "@/hooks/useActHistory";
import { cn } from "@/lib/utils";

export interface NarrativeChatProps {
  /** AI SDK messages — will be filtered to remove system messages */
  messages: UIMessage[];
  /** Send a message to the agent (optional — not provided in readOnly mode) */
  sendMessage?: (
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
  /** Whether it's the player's combat turn */
  isMyTurn?: boolean;
  /** Additional CSS classes for the outer wrapper */
  className?: string;
  /** Session ID — enables EventBus-driven PLAYER_INPUT_REQUESTED inline forms */
  sessionId?: string;
  /** When true, hides the input form (joiner/observer mode) */
  readOnly?: boolean;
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
  isMyTurn = false,
  className,
  sessionId,
  readOnly,
}: NarrativeChatProps) {
  const [inputValue, setInputValue] = useState("");
  const [inputDisabled, setInputDisabled] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Filter system messages before rendering
  const narrativeMessages = filterNarrativeMessages(messages);

  const {
    actSummaries,
    expandedActs,
    expandAct,
    collapseAct,
    loading: actsLoading,
  } = useActHistory(sessionId ?? "");

  const closedActs = actsLoading ? [] : actSummaries.filter((a) => a.status === "closed");

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || isStreaming || inputDisabled || !sendMessage) return;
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

  const handleStop = useCallback(() => {
    stop();

    // Best-effort cancel any in-flight server-side action round
    if (sessionId) {
      fetch(`/api/sessions/${sessionId}/action-round`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      }).catch(() => {});
    }

    // Submit synthetic cancelled output for any pending requestPartyActions tool calls
    // so the AI SDK message thread isn't left stuck on an unresolved tool call
    for (const message of messages) {
      if (message.role !== "assistant") continue;
      for (const part of message.parts) {
        if (!isToolUIPart(part)) continue;
        if (getToolName(part) !== "requestPartyActions") continue;
        const dynamicPart = part as DynamicToolUIPart;
        const { state } = dynamicPart;
        // Skip if already resolved
        if (state === "output-available" || state === "output-error" || state === "output-denied") {
          continue;
        }
        void addToolOutput({
          tool: "requestPartyActions",
          toolCallId: dynamicPart.toolCallId,
          output: { actions: [], cancelled: true },
        });
      }
    }
  }, [stop, addToolOutput, sessionId, messages]);

  return (
    <div className={cn("flex flex-col h-full", className)}>
      {/* Past acts — collapsed summary cards */}
      {closedActs.length > 0 && (
        <div className="px-3 pt-2">
          {closedActs.map((act) => {
            const expanded = expandedActs.get(act.actNumber);
            return (
              <ActSummaryCard
                key={act.id}
                act={act}
                expanded={!!expanded}
                loading={expanded?.loading ?? false}
                onExpand={() => expandAct(act.actNumber)}
                onCollapse={() => collapseAct(act.actNumber)}
                messages={expanded?.messages}
                renderMessages={(msgs) => (
                  <GameChatMessages
                    messages={msgs as UIMessage[]}
                    isStreaming={false}
                    addToolOutput={addToolOutput}
                  />
                )}
              />
            );
          })}
        </div>
      )}

      {/* Messages area — renders filtered messages with inline tool cards */}
      <GameChatMessages
        messages={narrativeMessages}
        isStreaming={isStreaming}
        addToolOutput={addToolOutput}
        onInteractiveStateChange={handleInteractiveStateChange}
        sessionId={sessionId}
        readOnly={readOnly}
      />

      {/* Input area — hidden in readOnly/joiner mode */}
      {!readOnly && (
        <form
          onSubmit={handleSubmit}
          className="flex-shrink-0 px-3 py-2 border-t-2"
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
              className="flex-1 text-[length:var(--typo-body)]"
            />
            {isStreaming ? (
              <Button type="button" variant="pixel" size="sm" pixelFont onClick={handleStop}>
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
      )}
    </div>
  );
}
