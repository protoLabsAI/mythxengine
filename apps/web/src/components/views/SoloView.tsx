"use client";

import { useCallback } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { type AIPartyMember } from "@/components/game/AIPartyMemberCard";
import { HudBar } from "@/components/game/HudBar";
import { NarrativeChat } from "@/components/game/NarrativeChat";
import { GameLoopView } from "@/components/views/GameLoopView";
import { GameLogDrawer } from "@/components/game-log";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";
import { useResizablePane } from "@/hooks/useResizablePane";
import { cn } from "@/lib/utils";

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
}

/**
 * SoloView - Split-pane RPG game interface
 *
 * Layout:
 * ```
 * +-------------------------------------------------------+-----------+
 * |  HUD BAR: [Roz 11/11] [Marco 12/12]  Day 1  Rusty Tap |           |
 * +-------------------------------------------------------+  GAME LOG |
 * |  NARRATIVE CHAT (~60% height)                         |  (drawer) |
 * |  Story text, dialogue, dice rolls, combat inline      |           |
 * |  [ Player input bar ]                                 |           |
 * +=================== horizontal drag handle ============+           |
 * |  ARTIFACT PANEL (~40% height)                         |           |
 * |  Character portrait, scene images, dice, inventory    |           |
 * +-------------------------------------------------------+-----------+
 * ```
 *
 * The center pane is resizable via a horizontal drag handle.
 * Default split: 60% narrative (top) / 40% artifacts (bottom).
 *
 * Note: retro CRT scanline effect and viewport constraints are provided
 * by the parent GameSessionLayout — this component only renders content.
 */
export function SoloView({
  sessionId,
  characterId,
  aiParty = [],
  location,
  className,
  messages,
  sendMessage,
  isStreaming,
  status,
  stop,
  addToolOutput,
}: SoloViewProps) {
  const { state, getCharacter, setPlayMode } = useGameState();
  const playMode = state.playMode ?? "interactive";

  const { combat, time } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  // Resolve live HP for party members from GameStateContext for real-time updates
  const partyMembers = aiParty.map((member) => getCharacter(member.id) ?? member);

  // Resizable split pane — horizontal (left artifact / right chat), default 40/60
  const { splitPercent, isDragging, handleMouseDown } = useResizablePane({
    defaultPercent: 40,
    minPercent: 25,
    maxPercent: 65,
    direction: "horizontal",
  });

  // Wrapped sendMessage: if in auto mode when user submits, switch to interactive first
  const handleNarrativeSend = useCallback(
    async (message?: { text: string; messageId?: string }, options?: { body?: object }) => {
      if (message?.text && !message.text.startsWith("[SYSTEM:") && playMode === "auto") {
        setPlayMode("interactive");
        await sendMessage({ text: "[SYSTEM:SET_PLAY_MODE] mode=interactive" });
      }
      await sendMessage(message, options);
    },
    [sendMessage, playMode, setPlayMode]
  );

  // Play mode toggle — switches mode and notifies agent
  const handleTogglePlayMode = useCallback(async () => {
    const newMode = playMode === "auto" ? "interactive" : "auto";
    setPlayMode(newMode);
    await sendMessage({ text: `[SYSTEM:SET_PLAY_MODE] mode=${newMode}` });
  }, [playMode, setPlayMode, sendMessage]);

  return (
    <div
      className={cn("h-full flex flex-col", className)}
      style={{ background: "var(--background)" }}
    >
      {/* HUD Bar — top status bar with character HP, time, location, etc. */}
      <HudBar
        character={myCharacter}
        partyMembers={partyMembers}
        time={time}
        location={location}
        playMode={playMode}
      />

      {/* Main area: left artifact + right chat + game log drawer */}
      <div className="flex-1 flex overflow-hidden">
        {/* Split pane container — artifact (left) + narrative (right) */}
        <main className="flex-1 flex overflow-hidden" data-split-container="true">
          {/* Left: Scene Panel (replaces Artifact Panel) */}
          <div className="overflow-hidden flex-shrink-0" style={{ width: `${splitPercent}%` }}>
            <GameLoopView
              sessionId={sessionId}
              characterId={characterId}
              messages={messages}
              sendMessage={handleNarrativeSend}
              className="h-full"
            />
          </div>

          {/* Vertical drag handle */}
          <div
            className={cn(
              "flex-shrink-0 w-2 flex items-center justify-center cursor-col-resize",
              "hover:bg-[var(--primary)]/20",
              isDragging && "bg-[var(--primary)]/30"
            )}
            onMouseDown={handleMouseDown}
            title="Drag to resize panels"
            style={{ userSelect: "none" }}
          >
            <div className="flex flex-col gap-1">
              <div
                className="w-1 h-1"
                style={{ background: "var(--foreground-muted)", opacity: isDragging ? 1 : 0.5 }}
              />
              <div
                className="w-1 h-1"
                style={{ background: "var(--foreground-muted)", opacity: isDragging ? 1 : 0.5 }}
              />
              <div
                className="w-1 h-1"
                style={{ background: "var(--foreground-muted)", opacity: isDragging ? 1 : 0.5 }}
              />
            </div>
          </div>

          {/* Right: Narrative Chat */}
          <div className="flex-1 overflow-hidden min-w-0">
            <NarrativeChat
              messages={messages}
              sendMessage={handleNarrativeSend}
              isStreaming={isStreaming}
              status={status}
              stop={stop}
              addToolOutput={addToolOutput}
              playMode={playMode}
              onTogglePlayMode={handleTogglePlayMode}
              isMyTurn={isMyTurn}
              className="h-full"
            />
          </div>
        </main>

        {/* Game Log Drawer — collapsible event feed */}
        <GameLogDrawer defaultOpen={false}>
          <GameEventFeed sessionId={sessionId} />
        </GameLogDrawer>
      </div>
    </div>
  );
}
