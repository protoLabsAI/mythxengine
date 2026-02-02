"use client";

import { useCallback } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import {
  CharacterCard,
  TimeTrackerInline,
  OutcomePanel,
  ActionInput,
  SituationPanel,
  type QuickAction,
} from "@/components/game";
import { AIPartyMemberList, type AIPartyMember } from "@/components/game/AIPartyMemberCard";
import { InterruptOverlay } from "@/components/interrupts";
import { cn } from "@/lib/utils";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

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
  /** Chat/narrative component to render */
  chatComponent?: React.ReactNode;
  /** Callback when player submits an action */
  onAction?: (action: string) => void;
  /** Callback when quick action is clicked */
  onQuickAction?: (action: QuickAction) => void;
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
 * SoloView - Single-player view with AI GM and party
 *
 * Optimized 2-column layout for solo play:
 * - Left sidebar: Own character, AI party, situation
 * - Right main: Narrative/chat, outcomes, action input
 *
 * Key differences from PlayerView:
 * - No role toggle (always player view)
 * - Prominent action input
 * - AI party members instead of human players
 * - Situation panel for scene context
 *
 * @example
 * ```tsx
 * <SoloView
 *   sessionId={sessionId}
 *   characterId={myCharacter.id}
 *   aiParty={aiPartyMembers}
 *   chatComponent={<GameChat />}
 *   onAction={(action) => sendToAgent(action)}
 *   sceneSummary="You stand at the cave entrance..."
 *   location="Cave Entrance"
 * />
 * ```
 */
export function SoloView({
  sessionId,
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

  const { combat, time, clocks } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);

  // Handle action submission
  const handleAction = useCallback(
    (action: string) => {
      onAction?.(action);
    },
    [onAction]
  );

  // Handle quick action
  const handleQuickAction = useCallback(
    (action: QuickAction) => {
      onQuickAction?.(action);
    },
    [onQuickAction]
  );

  return (
    <div className={cn("flex h-full bg-[var(--background)]", className)}>
      {/* Left sidebar - Character, AI Party, Situation */}
      <aside
        className={cn(
          "w-72 flex flex-col overflow-hidden",
          "bg-[var(--background)]",
          "border-r-2 border-[var(--foreground-muted)]/30"
        )}
      >
        {/* Header */}
        <div
          className={cn(
            "px-3 py-2 flex items-center justify-between",
            "border-b-2 border-[var(--foreground-muted)]/30"
          )}
        >
          <span className="font-pixel text-xs text-[var(--primary)]">SOLO</span>
          <TimeTrackerInline time={time} />
          <div
            className={cn(
              "w-2 h-2 rounded-none",
              isConnected ? "bg-green-500" : "bg-red-500"
            )}
            title={isConnected ? "Connected" : "Disconnected"}
          />
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {/* My Character */}
          <section>
            <h2
              className={cn(
                "text-[10px] font-pixel text-[var(--foreground-muted)] uppercase mb-2"
              )}
            >
              My Character
            </h2>
            {myCharacter ? (
              <CharacterCard
                character={myCharacter}
                isCurrentTurn={isMyTurn}
                variant="default"
                showStress={true}
              />
            ) : (
              <div
                className={cn(
                  "text-center py-4 text-[var(--foreground-muted)] text-xs font-pixel",
                  pixelSurface,
                  "rounded-none"
                )}
              >
                No character assigned
              </div>
            )}
          </section>

          {/* AI Party Members */}
          {aiParty.length > 0 && (
            <section>
              <h2
                className={cn(
                  "text-[10px] font-pixel text-[var(--foreground-muted)] uppercase mb-2"
                )}
              >
                Party ({aiParty.length})
              </h2>
              <AIPartyMemberList
                members={aiParty}
                currentTurnId={combat?.currentTurnId}
              />
            </section>
          )}

          {/* Situation Panel */}
          <section>
            <h2
              className={cn(
                "text-[10px] font-pixel text-[var(--foreground-muted)] uppercase mb-2"
              )}
            >
              Situation
            </h2>
            <SituationPanel
              combat={combat}
              clocks={clocks}
              sceneSummary={sceneSummary}
              location={location}
              variant="default"
            />
          </section>
        </div>
      </aside>

      {/* Right main - Narrative, Outcomes, Input */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Narrative/Chat area */}
        <div className="flex-1 overflow-y-auto">
          {chatComponent ?? (
            <div
              className={cn(
                "flex items-center justify-center h-full",
                "text-[var(--foreground-muted)] font-pixel text-sm"
              )}
            >
              The story unfolds here...
            </div>
          )}
        </div>

        {/* Outcome panel */}
        <OutcomePanel
          sessionId={sessionId}
          mode="player"
          playerId={characterId}
          maxOutcomes={3}
          className={cn(
            "border-t-2 border-[var(--foreground-muted)]/30",
            "max-h-48"
          )}
        />

        {/* Action input */}
        <div
          className={cn(
            "p-4",
            "border-t-2 border-[var(--foreground-muted)]/30",
            "bg-[var(--surface)]"
          )}
        >
          <ActionInput
            sessionId={sessionId}
            onSubmit={handleAction}
            onQuickAction={handleQuickAction}
            disabled={!myCharacter}
            loading={loading}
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

      {/* Interrupt overlay for forms */}
      <InterruptOverlay />
    </div>
  );
}
