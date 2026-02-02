"use client";

import { useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { OutcomeDisplay, type TestOutcome } from "./OutcomeDisplay";
import { useEventBusContext } from "@/contexts/EventBusContext";

/**
 * Mode for filtering outcomes
 */
export type OutcomePanelMode = "gm" | "player" | "shared";

/**
 * Props for OutcomePanel component
 */
export interface OutcomePanelProps {
  /** Session ID for event subscription */
  sessionId: string;
  /** View mode - determines visibility filtering */
  mode: OutcomePanelMode;
  /** Player's character ID (for player mode filtering) */
  playerId?: string;
  /** Maximum number of outcomes to display */
  maxOutcomes?: number;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Outcome event payload from the event bus
 */
interface OutcomeEvent {
  outcome: TestOutcome;
  characterId?: string;
  isPublic?: boolean;
  timestamp: number;
}

/**
 * OutcomePanel - Displays recent dice roll outcomes
 *
 * Subscribes to dice events and displays outcomes based on mode:
 * - gm: sees all outcomes
 * - player: sees own outcomes only
 * - shared: sees public outcomes only
 *
 * @example
 * ```tsx
 * <OutcomePanel sessionId={sessionId} mode="gm" />
 * <OutcomePanel sessionId={sessionId} mode="player" playerId={characterId} />
 * ```
 */
export function OutcomePanel({
  sessionId: _sessionId, // Reserved for future channel-based subscription
  mode,
  playerId,
  maxOutcomes = 5,
  className,
}: OutcomePanelProps) {
  const [outcomes, setOutcomes] = useState<OutcomeEvent[]>([]);
  const { setEventHandlers } = useEventBusContext();

  // Filter outcomes based on mode
  const filterOutcome = useCallback(
    (event: OutcomeEvent): boolean => {
      switch (mode) {
        case "gm":
          // GM sees all outcomes
          return true;
        case "player":
          // Player sees only their own outcomes
          return event.characterId === playerId;
        case "shared":
          // Shared view sees only public outcomes
          return event.isPublic === true;
        default:
          return false;
      }
    },
    [mode, playerId]
  );

  // Handle incoming dice events
  const handleDiceEvent = useCallback(
    (event: { type: string; payload: unknown }) => {
      if (event.type === "TEST_RESOLVED" || event.type === "DICE_ROLLED") {
        const outcomeEvent = event.payload as OutcomeEvent;
        if (filterOutcome(outcomeEvent)) {
          setOutcomes((prev) => {
            const updated = [outcomeEvent, ...prev].slice(0, maxOutcomes);
            return updated;
          });
        }
      }
    },
    [filterOutcome, maxOutcomes]
  );

  // Subscribe to events
  useEffect(() => {
    setEventHandlers({
      onEvent: handleDiceEvent,
    });
  }, [setEventHandlers, handleDiceEvent]);

  // Note: latestOutcome could be passed up to parent via callback if needed
  // for GM guidance panel integration

  return (
    <div className={cn("flex flex-col", className)}>
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-800">
        <h3 className="text-xs text-gray-500 uppercase">Recent Outcomes</h3>
      </div>

      {/* Outcomes list */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
        {outcomes.length === 0 ? (
          <div className="text-center py-4 text-gray-500 text-sm">
            No rolls yet
          </div>
        ) : (
          outcomes.map((event, index) => (
            <OutcomeDisplay
              key={`${event.timestamp}-${index}`}
              outcome={event.outcome}
              variant="compact"
              showGMMoves={mode === "gm"}
              showPositionEffect={mode === "gm" || mode === "player"}
            />
          ))
        )}
      </div>
    </div>
  );
}
