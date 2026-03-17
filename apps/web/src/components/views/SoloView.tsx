"use client";

import { useState, useCallback } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { useHotkey } from "@/hooks";
import { PixelWindow } from "@/components/fantasy";
import { SplitLayout } from "@/components/layouts";
import { ScrollArea, SidebarHeader } from "@/components/ui";
import { GameChat, type ChatMessage } from "@/components/chat";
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
}

/**
 * Convert AI SDK UIMessage[] to GameChat ChatMessage[] for rendering.
 *
 * Extracts text content from message parts. Tool invocations and other
 * non-text parts are skipped for now (they will be rendered as inline
 * components in a future milestone).
 */
function toGameChatMessages(messages: UIMessage[]): ChatMessage[] {
  return messages
    .map((msg): ChatMessage | null => {
      // Extract text from parts
      const textContent = msg.parts
        .filter((part): part is { type: "text"; text: string } => part.type === "text")
        .map((part) => part.text)
        .join("");

      // Skip empty messages (e.g., tool-only assistant messages)
      if (!textContent.trim() && msg.role !== "system") return null;

      return {
        id: msg.id,
        role: msg.role as "user" | "assistant" | "system",
        content: textContent,
      };
    })
    .filter((msg): msg is ChatMessage => msg !== null);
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
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  status,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  stop,
}: SoloViewProps) {
  const { state, getCharacter } = useGameState();
  const { isConnected } = useEventBusContext();
  const [showInventory, setShowInventory] = useState(false);

  // Keyboard shortcut: I to toggle inventory
  useHotkey({ key: "i" }, () => setShowInventory((prev) => !prev));

  const { combat, time, clocks } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  // Convert UIMessage[] to ChatMessage[] for the GameChat component
  const chatMessages = toGameChatMessages(messages);

  // Handle sending messages via GameChat
  const handleSend = useCallback(
    (content: string) => {
      sendMessage({ text: content });
    },
    [sendMessage]
  );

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

  // Main Content -- AI SDK powered GameChat
  const MainContent = (
    <GameChat
      messages={chatMessages}
      onSend={handleSend}
      isLoading={isStreaming}
      title="Adventure"
      initialMessage={isMyTurn ? "It's your turn! What do you do?" : "The adventure awaits..."}
      placeholder={isMyTurn ? "It's your turn! What do you do?" : "What do you do?"}
      className="h-full"
    />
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
