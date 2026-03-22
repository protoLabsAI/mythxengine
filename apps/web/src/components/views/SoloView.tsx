"use client";

import { useState, useCallback, useRef } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { useHotkey } from "@/hooks";
import { PixelWindow } from "@/components/fantasy";
import { SplitLayout } from "@/components/layouts";
import { ScrollArea, SidebarHeader } from "@/components/ui";
import { GameChatMessages } from "@/components/chat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CharacterCard, TimeTrackerInline, SituationPanel } from "@/components/game";
import { AIPartyMemberList, type AIPartyMember } from "@/components/game/AIPartyMemberCard";
import { InventoryPanel } from "@/components/inventory";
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
  /** AI party members */
  aiParty?: AIPartyMember[];
  /** Current scene summary for situation panel */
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
 * SoloView - Chat-first RPG game interface
 *
 * Layout with AI SDK chat as the primary game surface:
 * - Status Rail (left): Character, AI party, situation panels
 * - Chat (center): Game chat -- narrative, dice cards, dialogue, combat inline
 * - Game Event Feed (right): Collapsible event cards
 *
 * Uses SplitLayout for consistent game screen composition.
 * Renders message.parts directly via GameChatMessages for inline tool cards.
 *
 * Layout structure:
 * ```
 * +----------------+---------------------------------+--------------+
 * |  STATUS RAIL   |         GAME CHAT               |  GAME LOG    |
 * |  (PixelWindow) |                                 |  (drawer)    |
 * | +------------+ |  +-------------------------+    | +----------+ |
 * | | CHARACTER  | |  |  Game narrative,        |    | | Events   | |
 * | | HP ----    | |  |  dice rolls, dialogue,  |    | | Feed     | |
 * | +------------+ |  |  shop, combat -- all    |    | +----------+ |
 * | +------------+ |  |  inline in chat         |    |              |
 * | | PARTY      | |  +-------------------------+    |              |
 * | +------------+ |  +-------------------------+    |              |
 * | +------------+ |  |     Chat Input          |    |              |
 * | | SITUATION  | |  +-------------------------+    |              |
 * | +------------+ |                                 |              |
 * +----------------+---------------------------------+--------------+
 * ```
 */
export function SoloView({
  sessionId,
  characterId,
  aiParty = [],
  sceneSummary,
  location,
  className,
  messages,
  sendMessage,
  isStreaming,

  status: _status,
  stop,
  addToolOutput,
}: SoloViewProps) {
  const { state, getCharacter, setPlayMode } = useGameState();
  const playMode = state.playMode ?? "interactive";
  const { isConnected } = useEventBusContext();
  const [showInventory, setShowInventory] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [inputDisabled, setInputDisabled] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut: I to toggle inventory
  useHotkey({ key: "i" }, () => setShowInventory((prev) => !prev));

  const { combat, time, clocks } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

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

  // Status Rail Header
  const StatusRailHeader = (
    <SidebarHeader
      title="SOLO"
      variant="pixel"
      connectionStatus={isConnected ? "connected" : "disconnected"}
    >
      <TimeTrackerInline time={time} />
    </SidebarHeader>
  );

  // Status Rail Content
  const StatusRailContent = (
    <>
      {StatusRailHeader}
      <ScrollArea
        variant="pixel"
        className="flex-1 px-2 pb-2 flex flex-col"
        style={{ gap: "var(--spacing-2, 16px)" }}
      >
        {/* My Character */}
        <PixelWindow title="CHARACTER" variant="default">
          {myCharacter ? (
            <CharacterCard
              character={myCharacter}
              isCurrentTurn={isMyTurn}
              variant="compact"
              showStress={true}
            />
          ) : (
            <p
              className="text-center font-pixel text-[10px]"
              style={{ color: "var(--foreground-muted)" }}
            >
              No character assigned
            </p>
          )}
        </PixelWindow>

        {/* AI Party Members */}
        {aiParty.length > 0 && (
          <PixelWindow title="PARTY" variant="simple">
            <AIPartyMemberList members={aiParty} currentTurnId={combat?.currentTurnId} />
          </PixelWindow>
        )}

        {/* Situation Panel */}
        <PixelWindow title="SITUATION" variant="simple">
          <SituationPanel
            combat={combat}
            clocks={clocks}
            sceneSummary={sceneSummary}
            location={location}
            variant="compact"
          />
        </PixelWindow>

        {/* Inventory toggle button */}
        <button
          type="button"
          onClick={() => setShowInventory((prev) => !prev)}
          className={cn(
            "w-full px-3 py-1.5 text-[10px] font-pixel uppercase tracking-wider",
            "border-2 rounded-none transition-colors",
            showInventory
              ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10"
              : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
          )}
        >
          Inventory [I]
        </button>

        {/* Inventory Panel (expandable) */}
        {showInventory && myCharacter && myCharacter.inventory && (
          <PixelWindow title="INVENTORY" variant="simple">
            <InventoryPanel
              inventory={myCharacter.inventory}
              characterName={myCharacter.name}
              compact
            />
          </PixelWindow>
        )}

        {/* Inventory not available message */}
        {showInventory && (!myCharacter || !myCharacter.inventory) && (
          <PixelWindow title="INVENTORY" variant="simple">
            <p
              className="text-center font-pixel text-[10px] py-4"
              style={{ color: "var(--foreground-muted)" }}
            >
              No inventory data available
            </p>
          </PixelWindow>
        )}
      </ScrollArea>
    </>
  );

  // Main Content -- AI SDK powered chat with message.parts rendering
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
          {/* AUTO badge — shown when in auto mode */}
          {playMode === "auto" && (
            <span
              className="font-pixel text-[8px] uppercase px-1.5 py-0.5 border"
              style={{
                background: "var(--accent)",
                color: "var(--accent-foreground, var(--primary))",
                borderColor: "var(--accent)",
              }}
            >
              AUTO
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

      {/* Messages area -- renders message.parts with inline tool cards */}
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

  // Game Event Feed
  const DrawerContent = (
    <GameLogDrawer defaultOpen={false}>
      <GameEventFeed sessionId={sessionId} />
    </GameLogDrawer>
  );

  return (
    <div className={cn("h-full", className)}>
      <SplitLayout
        statusRail={StatusRailContent}
        mainContent={MainContent}
        drawer={DrawerContent}
        drawerPosition="right"
        statusRailWidth="w-56"
      />
    </div>
  );
}
