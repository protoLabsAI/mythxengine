"use client";

import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  OutcomePanel,
} from "@/components/game";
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
export function SharedView({
  sessionId,
  narrativeComponent,
  className,
}: SharedViewProps) {
  const { state } = useGameState();
  const { isConnected } = useEventBusContext();

  const { characters, combat, time, clocks } = state;

  // All characters for display
  const playerCharacters = characters.filter((c) => c.isPlayer);
  const npcCharacters = characters.filter((c) => !c.isPlayer);

  return (
    <div className={cn("flex h-full bg-gray-950", className)}>
      {/* Left panel - Game state */}
      <aside className="w-80 bg-gray-900/50 border-r border-gray-800 flex flex-col overflow-hidden">
        {/* Header with time */}
        <div className="p-4 border-b border-gray-800">
          <TimeTracker time={time} variant="detailed" />
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Combat status */}
          {combat && combat.active && (
            <section>
              <h3 className="text-sm font-medium text-gray-400 mb-3">
                Combat
              </h3>
              <CombatStatus combat={combat} variant="default" />
            </section>
          )}

          {/* Active characters (no stress shown - private) */}
          <section>
            <h3 className="text-sm font-medium text-gray-400 mb-3">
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
              <h3 className="text-sm font-medium text-gray-400 mb-3">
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
              <h3 className="text-sm font-medium text-gray-400 mb-3">
                Clocks
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {clocks.map((clock) => (
                  <div
                    key={clock.id}
                    className="p-2 bg-gray-800/50 rounded border border-gray-700"
                  >
                    <div className="text-xs text-gray-400 mb-1">{clock.name}</div>
                    <div className="flex gap-1">
                      {Array.from({ length: clock.segments }, (_, i) => (
                        <div
                          key={i}
                          className={cn(
                            "w-3 h-3 rounded-sm",
                            i < clock.filled
                              ? clock.type === "countdown"
                                ? "bg-amber-500"
                                : "bg-blue-500"
                              : "bg-gray-600"
                          )}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Connection status footer */}
        <div className="p-3 border-t border-gray-800 flex items-center justify-between">
          <span className="text-xs text-gray-600">Shared Display</span>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-600">
              {isConnected ? "Live" : "Disconnected"}
            </span>
            <div
              className={cn(
                "w-2 h-2 rounded-full",
                isConnected ? "bg-green-500 animate-pixel-pulse" : "bg-red-500"
              )}
            />
          </div>
        </div>
      </aside>

      {/* Main panel - Narrative display */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {narrativeComponent ?? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center text-gray-600">
              <div className="text-6xl mb-4">sword</div>
              <div className="text-xl">Adventure Awaits</div>
              <div className="text-sm mt-2">
                Waiting for the story to begin...
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Right sidebar - Public outcomes */}
      <aside className="w-80 bg-gray-900/50 border-l border-gray-800 flex flex-col overflow-hidden">
        <OutcomePanel
          sessionId={sessionId}
          mode="shared"
          maxOutcomes={5}
          className="flex-1"
        />
      </aside>
    </div>
  );
}
