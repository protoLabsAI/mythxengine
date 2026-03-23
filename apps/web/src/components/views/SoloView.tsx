"use client";

import { useState, useCallback, useRef } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { GameChatMessages } from "@/components/chat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { type AIPartyMember } from "@/components/game/AIPartyMemberCard";
import { HudBar } from "@/components/game/HudBar";
import { GameLogDrawer } from "@/components/game-log";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";
import { cn } from "@/lib/utils";
import type { SystemEvent } from "@/hooks/use-rpg-agent";

/**
 * Props for SoloView component
 */
export interface SoloViewProps {
  /** Session ID */
  sessionId: string;
  /** Player's character ID */
  characterId: string;
  /** AI party members */
  aiParty?: AIPartyMember[];
  /** Current scene summary (reserved for future use) */
  sceneSummary?: string;
  /** Current location name */
  location?: string;
  /** Additional CSS classes */
  className?: string;
  /** AI SDK messages */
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
  /** System events from useRpgAgent for game log display */
  systemEvents?: SystemEvent[];
}

/**
 * SoloView - Chat-first RPG game interface
 *
 * Layout with a top HUD bar and AI SDK chat as the primary game surface:
 * - HUD Bar (top): Player HP, party HP, time, location, AUTO badge, settings
 * - Chat (center): Game chat — narrative, dice cards, dialogue, combat inline
 * - Game Event Feed (right): Collapsible event cards
 *
 * Renders message.parts directly via GameChatMessages for inline tool cards.
 *
 * Layout structure:
 * ```
 * +-----------------------------------------------------+--------------+
 * |  HUD BAR: [Roz 11/11] [Marco 12/12 | Dez 14/14]   |              |
 * |           Day 1, 10:47 PM  The Rusty Tap  [AUTO] ⚙ |              |
 * +-----------------------------------------------------+  GAME LOG    |
 * |         GAME CHAT                                   |  (drawer)    |
 * |  +-------------------------------------------+     | +----------+ |
 * |  |  Game narrative, dice rolls, dialogue,    |     | | Events   | |
 * |  |  shop, combat — all inline in chat        |     | | Feed     | |
 * |  +-------------------------------------------+     | +----------+ |
 * |  +-------------------------------------------+     |              |
 * |  |           Chat Input                      |     |              |
 * |  +-------------------------------------------+     |              |
 * +-----------------------------------------------------+--------------+
 * ```
 */
export function SoloView({
  sessionId,
  characterId,
  aiParty = [],
  location,
  className,
  messages,
  systemEvents = [],
  sendMessage,
  isStreaming,
  status: _status,
  stop,
  addToolOutput,
}: SoloViewProps) {
  const { state, getCharacter, setPlayMode } = useGameState();
  // Default auto-mode to OFF: only show as active when explicitly set to 'auto'
  const playMode = state.playMode === "auto" ? "auto" : "interactive";
  const [inputValue, setInputValue] = useState("");
  const [inputDisabled, setInputDisabled] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const { combat, time } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  // Resolve live HP for party members from GameStateContext for real-time updates
  const partyMembers = aiParty.map((member) => getCharacter(member.id) ?? member);

  // Handle sending messages
  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed || isStreaming || inputDisabled) return;
      setInputValue("");
      // If in auto mode, switch back to interactive before sending the user's message
      if (playMode === "auto") {
        setPlayMode("interactive");
        await sendMessage({ text: "[SYSTEM:SET_PLAY_MODE] mode=interactive" });
      }
      await sendMessage({ text: trimmed });
      inputRef.current?.focus();
    },
    [inputValue, sendMessage, isStreaming, inputDisabled, playMode, setPlayMode]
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

  // Track whether an interactive tool is active (disables input)
  const handleInteractiveStateChange = useCallback((hasActiveInteraction: boolean) => {
    setInputDisabled(hasActiveInteraction);
  }, []);

  // Main Content — AI SDK powered chat with message.parts rendering
  const MainContent = (
    <div
      className={cn(
        "h-full flex flex-col rounded-none",
        "border-4 border-[var(--primary)]",
        "shadow-pixel-raised"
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
          Adventure
        </h3>
        <div className="flex items-center gap-2">
          {isStreaming && (
            <span
              className="font-pixel text-[8px] uppercase animate-pixel-pulse"
              style={{ color: "var(--primary-foreground)" }}
            >
              Thinking...
            </span>
          )}
          {/* Play mode toggle button */}
          <button
            type="button"
            onClick={async () => {
              const newMode = playMode === "auto" ? "interactive" : "auto";
              setPlayMode(newMode);
              await sendMessage({ text: `[SYSTEM:SET_PLAY_MODE] mode=${newMode}` });
            }}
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
        </div>
      </div>

      {/* Messages area — renders message.parts with inline tool cards */}
      <GameChatMessages
        messages={messages}
        isStreaming={isStreaming}
        addToolOutput={addToolOutput}
        onInteractiveStateChange={handleInteractiveStateChange}
      />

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
  );

  return (
    <div
      className={cn("h-full flex flex-col", className)}
      style={{ background: "var(--background)" }}
    >
      {/* HUD Bar — replaces left sidebar panel */}
      <HudBar
        character={myCharacter}
        partyMembers={partyMembers}
        time={time}
        location={location}
        playMode={playMode}
      />

      {/* Main area: chat + right drawer */}
      <div
        className="flex-1 flex overflow-hidden"
        style={{ gap: "var(--spacing-2, 16px)" }}
      >
        <main className="flex-1 overflow-hidden">
          {MainContent}
        </main>

        <GameLogDrawer defaultOpen={false} systemEvents={systemEvents}>
          <GameEventFeed sessionId={sessionId} />
        </GameLogDrawer>
      </div>
    </div>
  );
}
