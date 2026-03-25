"use client";

import { useCallback } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { useGameLoop } from "@/hooks/use-game-loop";
import { HudBar } from "@/components/game/HudBar";
import { NarrativeChat } from "@/components/game/NarrativeChat";
import { GameLogDrawer } from "@/components/game-log";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";
import { cn } from "@/lib/utils";

/**
 * Props for SoloView component
 */
export interface SoloViewProps {
  /** Session ID */
  sessionId: string;
  /** Player's character ID */
  characterId: string;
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
 * SoloView - Chat-first RPG game interface
 *
 * The chat IS the game surface. Narrative, images, combat, dialogue,
 * and interactive elements all render inline in the chat stream.
 * Multiplayer = shared chat room where all players see each other's actions.
 *
 * Layout:
 * ```
 * +-------------------------------------------------------+-----------+
 * |  HUD BAR: [Roz 11/11] [Marco 12/12]  Day 1  Location  |           |
 * +-------------------------------------------------------+  GAME LOG |
 * |  NARRATIVE CHAT (full height)                         |  (drawer) |
 * |  Story text, hero images, dialogue, combat inline     |           |
 * |  PC/NPC portraits next to their chat bubbles          |           |
 * |  Interactive elements (items, scenes, etc.)           |           |
 * |  [ Player input bar ]                                 |           |
 * +-------------------------------------------------------+-----------+
 * ```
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
}: SoloViewProps) {
  const { state, getCharacter, setPlayMode } = useGameState();
  const { actions } = useGameLoop({ sessionId });
  const playMode = state.playMode ?? "interactive";

  const { combat, time } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  // Resolve all party members from GameStateContext for real-time HP updates
  const partyMembers = state.characters.filter((c) => c.id !== characterId);

  // Wrapped sendMessage: if in auto mode when user submits, switch to interactive
  // by invoking set_play_mode via game loop, then send the actual chat message
  const handleNarrativeSend = useCallback(
    async (message?: { text: string; messageId?: string }, options?: { body?: object }) => {
      if (message?.text && playMode === "auto") {
        setPlayMode("interactive");
        actions.customTool({
          toolName: "set_play_mode",
          input: { sessionId, mode: "interactive" },
        });
      }
      await sendMessage(message, options);
    },
    [sendMessage, playMode, setPlayMode, actions, sessionId]
  );

  // Play mode toggle — invokes set_play_mode tool via game loop
  // This persists the mode to session state and starts/stops auto-mode ticking
  const handleTogglePlayMode = useCallback(async () => {
    const newMode = playMode === "auto" ? "interactive" : "auto";
    setPlayMode(newMode);
    actions.customTool({ toolName: "set_play_mode", input: { sessionId, mode: newMode } });
  }, [playMode, setPlayMode, actions, sessionId]);

  return (
    <div
      className={cn("h-full flex flex-col", className)}
      style={{ background: "var(--background)" }}
    >
      {/* HUD Bar — top status bar with character HP, time, location */}
      <HudBar
        character={myCharacter}
        partyMembers={partyMembers}
        time={time}
        location={location}
        playMode={playMode}
        onTogglePlayMode={handleTogglePlayMode}
        sessionId={sessionId}
      />

      {/* Main area: full-screen chat + game log drawer */}
      <div className="flex-1 flex overflow-hidden">
        {/* Narrative Chat — the game surface */}
        <div className="flex-1 overflow-hidden min-w-0">
          <NarrativeChat
            messages={messages}
            sendMessage={handleNarrativeSend}
            isStreaming={isStreaming}
            status={status}
            stop={stop}
            addToolOutput={addToolOutput}
            isMyTurn={isMyTurn}
            className="h-full"
            sessionId={sessionId}
          />
        </div>

        {/* Game Log Drawer — collapsible event feed */}
        <GameLogDrawer defaultOpen={false}>
          <GameEventFeed sessionId={sessionId} />
        </GameLogDrawer>
      </div>
    </div>
  );
}
