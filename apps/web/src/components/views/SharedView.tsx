"use client";

import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  ClockList,
  OutcomePanel,
} from "@/components/game";
import { ConnectionStatusInline } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * Props for SharedView component
 */
export interface SharedViewProps {
  /** Session ID */
  sessionId: string;
  /** Narrative/chat display component */
  narrativeComponent?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SharedView - Read-only spectator/display view
 *
 * For shared screens (TV, projector) showing game state.
 * No interactive controls, optimized for viewing.
 *
 * Features:
 * - All characters visible (read-only, no stress - private)
 * - Combat status display
 * - Time and clocks visible
 * - Narrative feed (read-only chat)
 * - Right sidebar with public outcomes
 * - No interrupt handling
 */
export function SharedView({ sessionId, narrativeComponent, className }: SharedViewProps) {
  const { state } = useGameState();
  const { isConnected } = useEventBusContext();

  const { characters, combat, time, clocks } = state;

  // All characters for display
  const playerCharacters = characters.filter((c) => c.isPlayer);
  const npcCharacters = characters.filter((c) => !c.isPlayer);

  return (
    <div className={cn("flex h-full bg-[var(--background)]", className)}>
      {/* Left panel - Game state */}
      <aside className="w-80 bg-[var(--surface)] border-r border-[var(--foreground-muted)]/30 flex flex-col overflow-hidden">
        {/* Header with time */}
        <div className="p-4 border-b border-[var(--foreground-muted)]/30">
          <TimeTracker time={time} variant="detailed" />
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Combat status */}
          {combat && combat.active && (
            <section>
              <h3 className="text-[length:var(--typo-body)] font-medium text-[var(--foreground-muted)] mb-3">
                Combat
              </h3>
              <CombatStatus combat={combat} variant="default" />
            </section>
          )}

          {/* Active characters (no stress shown - private) */}
          <section>
            <h3 className="text-[length:var(--typo-body)] font-medium text-[var(--foreground-muted)] mb-3">
              Heroes
            </h3>
            <CharacterCardList
              characters={playerCharacters}
              currentTurnId={combat?.currentTurnId}
              variant="default"
              showStress={false}
            />
          </section>

          {/* NPCs (if any visible, no stress shown) */}
          {npcCharacters.length > 0 && (
            <section>
              <h3 className="text-[length:var(--typo-body)] font-medium text-[var(--foreground-muted)] mb-3">
                Other Characters
              </h3>
              <CharacterCardList
                characters={npcCharacters}
                currentTurnId={combat?.currentTurnId}
                variant="compact"
                showStress={false}
              />
            </section>
          )}

          {/* Clocks */}
          {clocks.length > 0 && (
            <section>
              <h3 className="text-[length:var(--typo-body)] font-medium text-[var(--foreground-muted)] mb-3">
                Clocks
              </h3>
              <ClockList clocks={clocks} variant="compact" />
            </section>
          )}
        </div>

        {/* Connection status footer */}
        <div className="p-3 border-t border-[var(--foreground-muted)]/30 flex items-center justify-between">
          <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
            Shared Display
          </span>
          <ConnectionStatusInline
            status={isConnected ? "connected" : "disconnected"}
            label={isConnected ? "Live" : "Disconnected"}
          />
        </div>
      </aside>

      {/* Main panel - Narrative display */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {narrativeComponent ?? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center text-[var(--foreground-muted)]">
              <div className="text-6xl mb-4">sword</div>
              <div className="text-[length:var(--typo-title)]">Adventure Awaits</div>
              <div className="text-[length:var(--typo-body)] mt-2">
                Waiting for the story to begin...
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Right sidebar - Public outcomes */}
      <aside className="w-80 bg-[var(--surface)] border-l border-[var(--foreground-muted)]/30 flex flex-col overflow-hidden">
        <OutcomePanel sessionId={sessionId} mode="shared" maxOutcomes={5} className="flex-1" />
      </aside>
    </div>
  );
}
