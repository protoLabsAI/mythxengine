"use client";

/**
 * GameLoopView — State-driven game interface with Scene Panel
 *
 * Renders entirely from GameStateContext + EventBus events.
 * Does NOT parse chat messages. Used when the game loop drives
 * state directly (vs. the chat-based SoloView).
 *
 * Layout:
 * ```
 * +-------------------------------------------------------+-----------+
 * |  HUD BAR: [Roz 11/11] [Marco 12/12]  Day 1  Rusty Tap |           |
 * +----+------------------------------------------+--------+  GAME LOG |
 * | CH | SCENE PANEL (center ~40%)  | EVENT FEED  |  (dr.) |
 * | AR | Location image from        | Dice, combat|        |
 * | BA | state (or placeholder)     | char events |        |
 * | R  | NPCs, navigation           | from EventBus        |
 * +----+------------------------------------------+--------+-----------+
 * ```
 *
 * CharacterBar is a narrow left column (~80px) showing persistent character
 * portraits with HP/stress bars and conditions. Clicking a character opens
 * an inline detail panel.
 *
 * If combat is active, a CombatStatus panel is shown above the event feed.
 */

import type { UIMessage } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { HudBar } from "@/components/game/HudBar";
import { ScenePanel } from "@/components/game/ScenePanel";
import { CombatStatus } from "@/components/game/CombatStatus";
import { CharacterBar } from "@/components/game/CharacterBar";
import { NarrativeLog } from "@/components/game/NarrativeLog";
import { GameLogDrawer } from "@/components/game-log";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";
import { useResizablePane } from "@/hooks/useResizablePane";
import { cn } from "@/lib/utils";

/**
 * Props for GameLoopView component
 */
export interface GameLoopViewProps {
  /** Session ID */
  sessionId: string;
  /** Player's character ID */
  characterId: string;
  /** Current location name */
  location?: string;
  /** AI SDK messages — passed to ScenePanel for scene state extraction */
  messages?: UIMessage[];
  /** Send a message to the game loop agent */
  sendMessage?: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Whether the agent is currently streaming */
  isStreaming?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GameLoopView — Renders the game interface entirely from GameStateContext.
 *
 * Scene panel displays current location with image (or placeholder),
 * connected locations as navigation options, and active NPCs.
 * Navigation triggers move actions via sendMessage.
 *
 * Game events (dice, combat, character updates) are rendered from the
 * EventBus via GameEventFeed.
 *
 * HudBar and CombatStatus update in real-time as GameStateContext changes.
 */
export function GameLoopView({
  sessionId,
  characterId,
  location,
  messages,
  sendMessage,
  isStreaming = false,
  className,
}: GameLoopViewProps) {
  const { state, getCharacter } = useGameState();

  const { combat, time } = state;
  const myCharacter = getCharacter(characterId);

  // Resolve AI party members (all non-player characters)
  const partyMembers = state.characters.filter(
    (c) => c.id !== characterId && c.isPlayer === false
  );

  // Resizable split pane — scene panel (left) / event feed (right)
  const { splitPercent, isDragging, handleMouseDown } = useResizablePane({
    defaultPercent: 40,
    minPercent: 25,
    maxPercent: 65,
    direction: "horizontal",
  });

  return (
    <div
      className={cn("h-full flex flex-col", className)}
      style={{ background: "var(--background)" }}
    >
      {/* HUD Bar — reads from GameStateContext for real-time updates */}
      <HudBar
        character={myCharacter}
        partyMembers={partyMembers}
        time={time}
        location={location}
        playMode={state.playMode ?? "interactive"}
      />

      {/* Main area: character bar + scene panel + event feed + game log drawer */}
      <div className="flex-1 flex overflow-hidden">
        {/* Character Bar — persistent portrait column on the left */}
        <aside
          className="flex-shrink-0 overflow-y-auto border-r border-[var(--foreground-muted)]/20 p-2"
          style={{ width: "88px" }}
          aria-label="Party characters"
        >
          <CharacterBar
            characterId={characterId}
            character={myCharacter}
            partyMembers={partyMembers}
            className="h-full"
          />
        </aside>

        {/* Split pane container */}
        <main className="flex-1 flex overflow-hidden" data-split-container="true">
          {/* Left: Scene Panel — location image, NPCs, navigation */}
          <div className="overflow-hidden flex-shrink-0" style={{ width: `${splitPercent}%` }}>
            <ScenePanel
              messages={messages ?? []}
              sendMessage={sendMessage ?? (async () => {})}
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

          {/* Right: Event Feed + optional Combat Status */}
          <div className="flex-1 overflow-hidden min-w-0 flex flex-col">
            {/* Combat Status — shown when combat is active */}
            {combat?.active && (
              <div className="flex-shrink-0 border-b border-[var(--foreground-muted)]/20">
                <CombatStatus
                  combat={combat}
                  variant="compact"
                  className="p-2"
                />
              </div>
            )}

            {/* Game Event Feed — driven by EventBus events */}
            <div className="flex-1 overflow-y-auto">
              <GameEventFeed sessionId={sessionId} />
            </div>
          </div>
        </main>

        {/* Game Log Drawer — collapsible event feed */}
        <GameLogDrawer defaultOpen={false}>
          <GameEventFeed sessionId={sessionId} />
        </GameLogDrawer>
      </div>

      {/* Narrative Log — slim panel at the bottom showing AI narration and player actions */}
      <NarrativeLog
        sessionId={sessionId}
        sendMessage={sendMessage}
        isStreaming={isStreaming}
      />
    </div>
  );
}
