"use client";

import { useState, useEffect, useCallback } from "react";
import { z } from "zod";
import { cn } from "@/lib/utils";
import { OutcomeDisplay } from "./OutcomeDisplay";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";

/**
 * Mode for filtering outcomes
 */
export type OutcomePanelMode = "gm" | "player" | "shared";

/**
 * Props for OutcomePanel component
 */
export interface OutcomePanelProps {
  /** Session ID for event subscription (optional, reserved for future channel-based subscription) */
  sessionId?: string;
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
 * Zod schema for validating outcome events from the event bus
 */
const OutcomeEventSchema = z.object({
  outcome: z.object({
    outcome: z.enum(["critical_success", "success", "partial", "failure", "critical_failure"]),
    roll: z.object({
      expression: z.string(),
      rolls: z.array(z.number()),
      total: z.number(),
      modifier: z.number().optional(),
      natural: z.number().optional(),
    }),
    difficulty: z.number(),
    margin: z.number(),
    skill: z.string().optional(),
    characterName: z.string().optional(),
    position: z.enum(["controlled", "risky", "desperate"]).optional(),
    effectLevel: z.enum(["limited", "standard", "great"]).optional(),
    context: z.string().optional(),
  }),
  characterId: z.string().optional(),
  isPublic: z.boolean().optional(),
  timestamp: z.number(),
});

/**
 * Outcome event payload from the event bus
 */
type OutcomeEvent = z.infer<typeof OutcomeEventSchema>;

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
  sessionId: _sessionId = "", // Reserved for future channel-based subscription
  mode,
  playerId,
  maxOutcomes = 5,
  className,
}: OutcomePanelProps) {
  // Suppress unused variable warning - sessionId reserved for future use
  void _sessionId;
  const [outcomes, setOutcomes] = useState<OutcomeEvent[]>([]);
  const { subscribe } = useEventBusContext();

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
        // Validate the payload with Zod
        const parseResult = OutcomeEventSchema.safeParse(event.payload);
        if (!parseResult.success) {
          console.warn("[OutcomePanel] Invalid outcome event payload:", parseResult.error);
          return;
        }
        const outcomeEvent = parseResult.data;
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
    const unsubscribe = subscribe("game", handleDiceEvent);
    return () => unsubscribe();
  }, [subscribe, handleDiceEvent]);

  // Note: latestOutcome could be passed up to parent via callback if needed
  // for GM guidance panel integration

  return (
    <div className={cn("flex flex-col", className)}>
      {/* Header */}
      <div className="px-3 py-2">
        <Label variant="pixel" className="text-[var(--foreground-muted)]">
          Recent Outcomes
        </Label>
      </div>
      <Separator />

      {/* Outcomes list */}
      <ScrollArea variant="pixel" pixelScrollbar className="flex-1 px-3 py-2">
        <div className="space-y-3">
          {outcomes.length === 0 ? (
            <div className="text-center py-4 text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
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
      </ScrollArea>
    </div>
  );
}
