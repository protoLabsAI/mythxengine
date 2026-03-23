"use client";

/**
 * GameLoopView — State-driven game interface with Scene Panel
 *
 * Renders entirely from GameStateContext + EventBus events.
 * Does NOT parse chat messages. Used when the game loop drives
 * state directly (vs. the chat-based SoloView).
 *
 * Layout (no combat):
 * ```
 * +-------------------------------------------------------+-----------+
 * |  HUD BAR: [Roz 11/11] [Marco 12/12]  Day 1  Rusty Tap |           |
 * +-------------------------------------------------------+  GAME LOG |
 * |  SCENE PANEL (left ~40%)  | EVENT FEED (right ~60%)   |  (drawer) |
 * |  Location image from      | Dice, combat, char        |           |
 * |  state (or placeholder)   | events from EventBus      |           |
 * |  NPCs, navigation         |                           |           |
 * +-------------------------------------------------------+-----------+
 * ```
 *
 * Layout (combat active):
 * ```
 * +-------------------------------------------------------+-----------+
 * |  HUD BAR                                              |           |
 * +-------------------------------------------------------+  GAME LOG |
 * |  COMBAT VIEW — TurnOrderBar + combatant cards +       |  (drawer) |
 * |  action panel + combat log                            |           |
 * +-------------------------------------------------------+-----------+
 * ```
 */

import type { UIMessage } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { HudBar } from "@/components/game/HudBar";
import { ScenePanel } from "@/components/game/ScenePanel";
import { CombatView } from "@/components/game/CombatView";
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
  /** Additional CSS classes */
  className?: string;
}

/**
 * GameLoopView — Renders the game interface entirely from GameStateContext.
 *
 * When combat is active, the main content area is replaced by CombatView which
 * shows the turn order bar, combatant cards, action selection panel, and combat log.
 * When combat ends (combat is null or combat.active is false), the scene panel and
 * event feed are restored automatically.
 *
 * Scene panel displays current location with image (or placeholder),
 * connected locations as navigation options, and active NPCs.
 * Navigation triggers move actions via sendMessage.
 *
 * Game events (dice, combat, character updates) are rendered from the
 * EventBus via GameEventFeed.
 *
 * HudBar updates in real-time as GameStateContext changes.
 */
export function GameLoopView({
  sessionId,
  characterId,
  location,
  messages,
  sendMessage,
  className,
}: GameLoopViewProps) {
  const { state, getCharacter } = useGameState();

  const { combat, time } = state;
  const myCharacter = getCharacter(characterId);
  const isCombatActive = combat?.active === true;

  // Resolve AI party members (all non-player characters)
  const partyMembers = state.characters.filter(
    (c) => c.id !== characterId && c.isPlayer === false
  );

  // Resizable split pane — scene panel (left) / event feed (right)
  // Only used when combat is NOT active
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

      {/* Main area */}
      <div className="flex-1 flex overflow-hidden">
        {isCombatActive && combat ? (
          /* ── Combat mode: full-screen CombatView ── */
          <>
            <main className="flex-1 overflow-hidden">
              <CombatView
                combat={combat}
                sessionId={sessionId}
                characterId={characterId}
                sendMessage={sendMessage ?? (async () => {})}
                className="h-full"
              />
            </main>

            {/* Game Log Drawer still accessible during combat */}
            <GameLogDrawer defaultOpen={false}>
              <GameEventFeed sessionId={sessionId} />
            </GameLogDrawer>
          </>
        ) : (
          /* ── Scene mode: split scene panel + event feed ── */
          <>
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

              {/* Right: Game Event Feed */}
              <div className="flex-1 overflow-hidden min-w-0 flex flex-col">
                <div className="flex-1 overflow-y-auto">
                  <GameEventFeed sessionId={sessionId} />
                </div>
              </div>
            </main>

            {/* Game Log Drawer — collapsible event feed */}
            <GameLogDrawer defaultOpen={false}>
              <GameEventFeed sessionId={sessionId} />
            </GameLogDrawer>
          </>
        )}
      </div>
    </div>
  );
}
