"use client";

import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  ClockList,
} from "@/components/game";
import { InterruptOverlay } from "@/components/interrupts";
import { cn } from "@/lib/utils";

/**
 * Props for GMView component
 */
export interface GMViewProps {
  /** Session ID */
  sessionId: string;
  /** Chat component to render */
  chatComponent?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GMView - Full game master view
 *
 * Shows all characters, combat controls, clocks, and full chat.
 * Has access to all game controls.
 *
 * Features:
 * - All characters visible (players + NPCs)
 * - Full combat management
 * - Clock controls
 * - Interrupt forms for testing
 * - Full chat with all messages
 */
export function GMView({
  chatComponent,
  className,
}: GMViewProps) {
  const { state } = useGameState();
  const { isConnected, connectionState } = useEventBusContext();

  const { characters, combat, time, clocks } = state;

  // Split characters into players and NPCs
  const playerCharacters = characters.filter((c) => c.isPlayer);
  const npcCharacters = characters.filter((c) => !c.isPlayer);

  return (
    <div className={cn("flex h-full", className)}>
      {/* Left sidebar - Characters & Combat */}
      <aside className="w-72 bg-gray-900 border-r border-gray-800 flex flex-col overflow-hidden">
        {/* Connection status */}
        <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
          <span className="text-xs text-gray-500 uppercase">GM View</span>
          <div
            className={cn(
              "w-2 h-2 rounded-full",
              isConnected ? "bg-green-500" : "bg-red-500"
            )}
            title={connectionState}
          />
        </div>

        {/* Time display */}
        <div className="px-3 py-2 border-b border-gray-800">
          <TimeTracker time={time} variant="compact" />
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
          {/* Combat tracker */}
          {combat && combat.active && (
            <section>
              <h3 className="text-xs text-gray-500 uppercase mb-2">Combat</h3>
              <CombatStatus combat={combat} variant="compact" />
            </section>
          )}

          {/* Player characters */}
          <section>
            <h3 className="text-xs text-gray-500 uppercase mb-2">
              Players ({playerCharacters.length})
            </h3>
            <CharacterCardList
              characters={playerCharacters}
              currentTurnId={combat?.currentTurnId}
              variant="compact"
            />
          </section>

          {/* NPCs */}
          {npcCharacters.length > 0 && (
            <section>
              <h3 className="text-xs text-gray-500 uppercase mb-2">
                NPCs ({npcCharacters.length})
              </h3>
              <CharacterCardList
                characters={npcCharacters}
                currentTurnId={combat?.currentTurnId}
                variant="compact"
              />
            </section>
          )}

          {/* Clocks */}
          {clocks.length > 0 && (
            <section>
              <h3 className="text-xs text-gray-500 uppercase mb-2">
                Clocks ({clocks.length})
              </h3>
              <ClockList clocks={clocks} variant="compact" />
            </section>
          )}
        </div>

        {/* GM Controls footer */}
        <div className="px-3 py-2 border-t border-gray-800 bg-gray-800/50">
          <span className="text-xs text-gray-500">
            Full GM controls enabled
          </span>
        </div>
      </aside>

      {/* Main content area - Chat */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {chatComponent ?? (
          <div className="flex-1 flex items-center justify-center text-gray-500">
            Chat interface goes here
          </div>
        )}
      </main>

      {/* Interrupt overlay */}
      <InterruptOverlay />
    </div>
  );
}
