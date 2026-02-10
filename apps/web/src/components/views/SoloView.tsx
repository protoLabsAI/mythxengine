"use client";

import { useCallback, useState } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { useStage } from "@/contexts/StageContext";
import { useHotkey } from "@/hooks";
import { PixelWindow } from "@/components/fantasy";
import { SplitLayout } from "@/components/layouts";
import { ScrollArea, SidebarHeader } from "@/components/ui";
import {
  CharacterCard,
  TimeTrackerInline,
  SituationPanel,
} from "@/components/game";
import { AIPartyMemberList, type AIPartyMember } from "@/components/game/AIPartyMemberCard";
import { InventoryPanel } from "@/components/inventory";
import { MainStage, CommandBar } from "@/components/stage";
import { GameLogDrawer } from "@/components/game-log";
import { InterruptOverlay } from "@/components/interrupts";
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
  /** Chat/narrative component to render in the drawer */
  chatComponent?: React.ReactNode;
  /** Callback when player submits an action */
  onAction?: (action: string) => void;
  /** Callback when quick action is clicked */
  onQuickAction?: (actionId: string) => void;
  /** Current scene summary for situation panel */
  sceneSummary?: string;
  /** Current location name */
  location?: string;
  /** Whether waiting for AI response */
  loading?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SoloView - 16-bit RPG-inspired game interface
 *
 * Pixel-perfect layout with classic RPG window composition:
 * - Status Rail (left): Character, AI party, situation panels in PixelWindows
 * - Main Stage (center): Dynamic content (narrative, dialogue, combat, etc.)
 * - Game Log Drawer (right): Collapsible chat history
 * - Command Bar (bottom): Quick actions and text input
 *
 * Uses SplitLayout for consistent game screen composition.
 *
 * Layout structure:
 * ```
 * ┌────────────────┬─────────────────────────────────┬──────────────┐
 * │  STATUS RAIL   │         MAIN STAGE              │  GAME LOG    │
 * │  (PixelWindow) │       (PixelWindow)             │  (drawer)    │
 * │ ┌────────────┐ │  ┌─────────────────────────┐   │ ┌──────────┐ │
 * │ │ CHARACTER  │ │  │  NarrativeStage /       │   │ │ GM msgs  │ │
 * │ │ HP ████░░  │ │  │  DialogueStage /        │   │ │ History  │ │
 * │ └────────────┘ │  │  MediaStage / Combat    │   │ └──────────┘ │
 * │ ┌────────────┐ │  └─────────────────────────┘   │              │
 * │ │ PARTY      │ │  ┌─────────────────────────┐   │              │
 * │ └────────────┘ │  │      COMMAND BAR        │   │              │
 * │ ┌────────────┐ │  └─────────────────────────┘   │              │
 * │ │ SITUATION  │ │                                 │              │
 * │ └────────────┘ │                                 │              │
 * └────────────────┴─────────────────────────────────┴──────────────┘
 * ```
 *
 * @example
 * ```tsx
 * <SoloView
 *   sessionId={sessionId}
 *   characterId={myCharacter.id}
 *   aiParty={aiPartyMembers}
 *   chatComponent={<ChatInterface />}
 *   onAction={(action) => sendToAgent(action)}
 * />
 * ```
 */
export function SoloView({
  sessionId: _sessionId,
  characterId,
  aiParty = [],
  chatComponent,
  onAction,
  onQuickAction,
  sceneSummary,
  location,
  loading = false,
  className,
}: SoloViewProps) {
  const { state, getCharacter } = useGameState();
  const { isConnected } = useEventBusContext();
  const { setStage } = useStage();
  const [showInventory, setShowInventory] = useState(false);

  // Keyboard shortcut: I to toggle inventory
  useHotkey({ key: "i" }, () => setShowInventory((prev) => !prev));

  const { combat, time, clocks } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  // Handle action submission
  const handleAction = useCallback(
    (action: string) => {
      // When user starts typing, transition from welcome to narrative
      setStage("narrative", {
        type: "narrative",
        data: { text: "Processing your action...", location },
      });
      onAction?.(action);
    },
    [onAction, setStage, location]
  );

  // Handle quick action
  const handleQuickAction = useCallback(
    (actionId: string) => {
      onQuickAction?.(actionId);
    },
    [onQuickAction]
  );

  // Handle dialogue response
  const handleDialogueResponse = useCallback(
    (response: string) => {
      onAction?.(response);
    },
    [onAction]
  );

  // Handle combat command
  const handleCombatCommand = useCallback(
    (command: string) => {
      onAction?.(command);
    },
    [onAction]
  );

  // Handle shop item purchase
  const handleShopBuy = useCallback(
    (item: { itemId: string; name: string; price: number }) => {
      onAction?.(`[STAGE:SHOP_BUY] ${JSON.stringify(item)}`);
    },
    [onAction]
  );

  // Handle leaving shop
  const handleShopLeave = useCallback(() => {
    onAction?.("[STAGE:SHOP_LEAVE]");
  }, [onAction]);

  // Handle rest continuation
  const handleRestContinue = useCallback(() => {
    onAction?.("[STAGE:REST_CONTINUE]");
  }, [onAction]);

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
            <AIPartyMemberList
              members={aiParty}
              currentTurnId={combat?.currentTurnId}
            />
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
        {showInventory && myCharacter && (myCharacter as any).inventory && (
          <PixelWindow title="INVENTORY" variant="simple">
            <InventoryPanel
              inventory={(myCharacter as any).inventory}
              characterName={myCharacter.name}
              compact
            />
          </PixelWindow>
        )}

        {/* Inventory not available message */}
        {showInventory && (!myCharacter || !(myCharacter as any).inventory) && (
          <PixelWindow title="INVENTORY" variant="simple">
            <p className="text-center font-pixel text-[10px] py-4" style={{ color: "var(--foreground-muted)" }}>
              No inventory data available
            </p>
          </PixelWindow>
        )}
      </ScrollArea>
    </>
  );

  // Main Content
  const MainContent = (
    <MainStage
      className="h-full"
      onDialogueResponse={handleDialogueResponse}
      onCombatCommand={handleCombatCommand}
      onShopBuy={handleShopBuy}
      onShopLeave={handleShopLeave}
      onRestContinue={handleRestContinue}
    />
  );

  // Command Bar
  const CommandBarContent = (
    <div className="px-2 pb-2">
      <CommandBar
        onAction={handleAction}
        onQuickAction={handleQuickAction}
        disabled={!myCharacter}
        loading={loading}
        isMyTurn={isMyTurn}
        placeholder={
          isMyTurn
            ? "It's your turn! What do you do?"
            : myCharacter
              ? "What do you do?"
              : "Create a character to begin..."
        }
      />
    </div>
  );

  // Game Log Drawer
  const DrawerContent = (
    <GameLogDrawer defaultOpen={false}>
      {chatComponent}
    </GameLogDrawer>
  );

  return (
    <div className={cn("h-full", className)}>
      <SplitLayout
        statusRail={StatusRailContent}
        mainContent={MainContent}
        commandBar={CommandBarContent}
        drawer={DrawerContent}
        drawerPosition="right"
        statusRailWidth="w-56"
      />
      {/* Interrupt overlay for forms */}
      <InterruptOverlay />
    </div>
  );
}
