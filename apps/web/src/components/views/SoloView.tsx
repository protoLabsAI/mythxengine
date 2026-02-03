"use client";

import { useCallback } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { useStage } from "@/contexts/StageContext";
import { PixelWindow } from "@/components/fantasy";
import {
  CharacterCard,
  TimeTrackerInline,
  SituationPanel,
} from "@/components/game";
import { AIPartyMemberList, type AIPartyMember } from "@/components/game/AIPartyMemberCard";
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

  return (
    <div className={cn("flex h-full bg-[var(--background)]", className)}>
      {/* Status Rail - Character, AI Party, Situation */}
      <aside
        className="w-56 flex flex-col overflow-hidden bg-[var(--background)]"
        style={{ gap: "var(--spacing-2, 16px)" }}
      >
        {/* Header */}
        <div
          className={cn(
            "px-3 py-2 flex items-center justify-between",
            "border-b-4 border-[var(--primary)]"
          )}
        >
          <span className="font-pixel text-[10px] text-[var(--primary)]">SOLO</span>
          <TimeTrackerInline time={time} />
          <div
            className={cn(
              "w-2 h-2",
              isConnected ? "bg-green-500" : "bg-red-500"
            )}
            title={isConnected ? "Connected" : "Disconnected"}
          />
        </div>

        {/* Scrollable status panels */}
        <div
          className="flex-1 overflow-y-auto px-2 pb-2 flex flex-col"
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
        </div>
      </aside>

      {/* Main Stage Area */}
      <main
        className="flex-1 flex flex-col overflow-hidden"
        style={{ gap: "var(--spacing-2, 16px)" }}
      >
        {/* Stage content */}
        <MainStage
          className="flex-1"
          onDialogueResponse={handleDialogueResponse}
          onCombatCommand={handleCombatCommand}
        />

        {/* Command Bar */}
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
      </main>

      {/* Game Log Drawer */}
      <GameLogDrawer defaultOpen={false}>
        {chatComponent}
      </GameLogDrawer>

      {/* Interrupt overlay for forms */}
      <InterruptOverlay />
    </div>
  );
}
