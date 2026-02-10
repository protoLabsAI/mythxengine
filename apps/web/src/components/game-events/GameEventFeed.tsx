"use client";

import { useEffect, useRef } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  useGameEventFeed,
  deriveOutcome,
  type GameEvent,
  type DiceRolledPayload,
  type TestResolvedPayload,
  type DamageDealtPayload,
  type StressChangedPayload,
  type ClockTickedPayload,
  type CharacterUpdatedPayload,
} from "@/hooks/use-game-event-feed";
import { DiceRollCard } from "./DiceRollCard";
import { TestOutcomeCard } from "./TestOutcomeCard";
import { AttackResultCard } from "./AttackResultCard";
import { StressChangeCard } from "./StressChangeCard";
import { ClockTickCard } from "./ClockTickCard";
import { CharacterUpdateCard } from "./CharacterUpdateCard";

// ============================================================================
// Event Card Renderer
// ============================================================================

function renderEvent(event: GameEvent) {
  switch (event.type) {
    case "DICE_ROLLED": {
      const p = event.payload as DiceRolledPayload;
      return (
        <DiceRollCard
          key={event.id}
          expression={p.expression}
          rolls={p.rolls}
          total={p.total}
          critical={p.critical}
        />
      );
    }

    case "TEST_RESOLVED": {
      const p = event.payload as TestResolvedPayload;
      const outcome = deriveOutcome(p.margin, p.critical);
      return (
        <TestOutcomeCard
          key={event.id}
          characterName={p.characterName}
          skill={p.skill ?? p.ability}
          outcome={outcome}
          margin={p.margin}
          roll={p.roll}
        />
      );
    }

    case "DAMAGE_DEALT": {
      const p = event.payload as DamageDealtPayload;
      const outcome = p.outcome ?? "success";
      return (
        <AttackResultCard
          key={event.id}
          attackerName={p.attackerName}
          defenderName={p.defenderName}
          hit={p.damage > 0}
          damage={p.damage}
          outcome={outcome}
          defenderHp={p.defenderHp ?? 0}
          defenderMaxHp={p.defenderMaxHp ?? 1}
          defeated={p.defeated}
        />
      );
    }

    case "STRESS_CHANGED": {
      const p = event.payload as StressChangedPayload;
      return (
        <StressChangeCard
          key={event.id}
          characterName={p.characterName}
          previousStress={p.previousStress}
          newStress={p.newStress}
          maxStress={p.maxStress}
          reason={p.reason}
        />
      );
    }

    case "CLOCK_TICKED": {
      const p = event.payload as ClockTickedPayload;
      return (
        <ClockTickCard
          key={event.id}
          clockName={p.name}
          previousFilled={p.previousFilled ?? Math.max(0, p.filled - 1)}
          newFilled={p.filled}
          totalSegments={p.segments}
          type={p.type}
          reason={p.reason}
          completed={p.completed}
          triggerEffect={p.triggerEffect}
        />
      );
    }

    case "CHARACTER_UPDATED": {
      const p = event.payload as CharacterUpdatedPayload;
      const changes = Object.entries(p.changes).map(
        ([key, value]) => `${key}: ${String(value)}`
      );
      if (changes.length === 0) return null;
      return (
        <CharacterUpdateCard
          key={event.id}
          characterName={p.characterName}
          changes={changes}
        />
      );
    }

    default:
      return null;
  }
}

// ============================================================================
// GameEventFeed Component
// ============================================================================

export interface GameEventFeedProps {
  sessionId: string;
  className?: string;
}

/**
 * GameEventFeed - Scrolling event feed that renders game event cards
 *
 * Subscribes to WebSocket events (dice, combat, character, clocks) and
 * renders them as styled cards. Auto-scrolls to newest event.
 */
export function GameEventFeed({ sessionId, className }: GameEventFeedProps) {
  const { events } = useGameEventFeed(sessionId);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new events arrive
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [events.length]);

  return (
    <div className={className} style={{ height: "100%" }}>
      <ScrollArea variant="pixel" className="h-full">
        <div className="p-2 space-y-1">
          {events.length === 0 ? (
            <p
              className="text-center font-pixel text-[10px] py-8"
              style={{ color: "var(--foreground-muted)" }}
            >
              No events yet
            </p>
          ) : (
            events.map((event) => renderEvent(event))
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>
    </div>
  );
}
