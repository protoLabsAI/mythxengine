"use client";

import React, { useState, useCallback, useRef } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { HudBar } from "@/components/game/HudBar";
import { PartyPanel } from "@/components/game/PartyPanel";
import { GameLogDrawer } from "@/components/game-log";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";
import { ToolActivityLog } from "@/components/game-events/ToolActivityLog";
import { NarrativeChat } from "@/components/game/NarrativeChat";
import { GamePageView } from "@/components/views/GamePageView";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** View mode: "chat" for freeform chat scroll, "pages" for scene-based pages */
export type GameViewMode = "chat" | "pages";

export interface SoloViewProps {
  sessionId: string;
  characterId: string;
  location?: string;
  className?: string;
  messages: UIMessage[];
  sendMessage?: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  isStreaming: boolean;
  status: ChatStatus;
  stop: () => void;
  addToolOutput: (options: { tool: string; toolCallId: string; output: unknown }) => Promise<void>;
  /** When true, hides the input form (joiner/observer mode) */
  readOnly?: boolean;
  /** View mode — "chat" (freeform scroll) or "pages" (scene-based). Default: "chat" */
  viewMode?: GameViewMode;
}

/**
 * SoloView — the main gameplay view for solo sessions.
 *
 * Pure solo experience: HUD, narrative chat, party panel, game log.
 * No multiplayer elements (join codes, invite links, chorus channel).
 */
export function SoloView({
  sessionId,
  characterId,
  location,
  className,
  messages,
  sendMessage,
  isStreaming,
  status,
  stop,
  addToolOutput,
  readOnly,
  viewMode = "pages",
}: SoloViewProps) {
  const { state, getCharacter } = useGameState();
  const { combat, time } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);
  const partyMembers = state.characters.filter((c) => c.id !== characterId);

  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || isStreaming || !sendMessage) return;
      setInputValue("");
      await sendMessage({ text: trimmed });
      inputRef.current?.focus();
    },
    [inputValue, sendMessage, isStreaming]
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
      className={cn("h-full flex flex-col", className)}
      style={{ background: "var(--background)" }}
    >
      <div className="flex items-center flex-shrink-0">
        <div className="flex-1 min-w-0">
          <HudBar character={myCharacter} time={time} location={location} />
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden relative">
        <div className="flex-1 overflow-hidden min-w-0 flex flex-col">
          {viewMode === "pages" ? (
            <GamePageView
              sessionId={sessionId}
              messages={messages}
              isStreaming={isStreaming}
              addToolOutput={addToolOutput}
              readOnly={readOnly}
              className="flex-1 min-h-0"
            />
          ) : (
            <NarrativeChat
              messages={messages}
              sendMessage={sendMessage}
              isStreaming={isStreaming}
              status={status}
              stop={stop}
              addToolOutput={addToolOutput}
              isMyTurn={isMyTurn}
              className="flex-1 min-h-0"
              sessionId={sessionId}
              readOnly={readOnly}
            />
          )}

          {/* Input form — pages mode only (NarrativeChat has its own) */}
          {viewMode === "pages" && !readOnly && (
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
                  placeholder={isMyTurn ? "It's your turn! What do you do?" : "What do you do?"}
                  disabled={isStreaming}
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
                    disabled={!inputValue.trim()}
                  >
                    Act
                  </Button>
                )}
              </div>
            </form>
          )}
        </div>

        <GameLogDrawer
          defaultOpen={false}
          partyContent={<PartyPanel partyMembers={partyMembers} sessionId={sessionId} />}
        >
          <GameEventFeed sessionId={sessionId} />
          <ToolActivityLog messages={messages} />
        </GameLogDrawer>
      </div>
    </div>
  );
}
