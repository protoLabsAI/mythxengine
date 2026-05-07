"use client";

import { useState, useEffect } from "react";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { CharacterSnapshot } from "@mythxengine/types";

/**
 * Agent state payload received via WebSocket events.
 *
 * Matches the AgentState type from @mythxengine/types but the payload
 * comes over the wire as a generic object.
 */
export interface AgentStatePayload {
  currentActivity: string | null;
  gameSnapshot: {
    characters?: CharacterSnapshot[];
    combat?: {
      active: boolean;
      round: number;
      currentTurnId?: string;
      combatants: Array<{ id: string; name: string }>;
    };
  } | null;
  sessionId: string | null;
  worldPackId: string | null;
  initialized?: boolean;
}

/**
 * Hook that subscribes to agent state updates via WebSocket EventBus.
 *
 * Replaces the CopilotKit useCoAgentStateRender pattern. Instead of
 * agent state being pushed through the CopilotKit provider, it arrives
 * via WebSocket events on the `session:{id}:agent-state` channel.
 *
 * @param sessionId - The game session ID to subscribe to
 * @returns The current agent state, or null if not yet received
 */
export function useAgentState(sessionId: string): AgentStatePayload | null {
  const { subscribe } = useEventBusContext();
  const [agentState, setAgentState] = useState<AgentStatePayload | null>(null);

  useEffect(() => {
    if (!sessionId) return;

    const unsub = subscribe<AgentStatePayload>(`session:${sessionId}:agent-state`, (event) => {
      setAgentState(event.payload);
    });

    return unsub;
  }, [sessionId, subscribe]);

  return agentState;
}

/**
 * Compact character HP/stress display for agent state rendering.
 *
 * Preserved from the original GameStateRenderer component that used
 * useCoAgentStateRender. Can be used to display character summaries
 * based on agent state events.
 */
export function CharacterSummary({ character }: { character: CharacterSnapshot }) {
  const hpPct = character.maxHp > 0 ? Math.round((character.hp / character.maxHp) * 100) : 100;

  const hpColor =
    hpPct > 60
      ? "text-[var(--success)]"
      : hpPct > 30
        ? "text-[var(--warning)]"
        : "text-[var(--error)]";

  return (
    <div className="flex items-center gap-2 text-[length:var(--typo-label)]">
      <span className="text-[var(--foreground-secondary)]">{character.name}</span>
      <span className={hpColor}>
        {character.hp}/{character.maxHp} HP
      </span>
      {character.stress && (
        <span className="text-[var(--primary)]">
          {character.stress.current}/{character.stress.max} Stress
        </span>
      )}
      {character.conditions.length > 0 && (
        <span className="text-[var(--warning)]">[{character.conditions.join(", ")}]</span>
      )}
    </div>
  );
}
