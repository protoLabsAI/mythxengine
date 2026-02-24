"use client";

import { useCoAgentStateRender } from "@copilotkit/react-core";
import type { AgentState, CharacterSnapshot } from "@rpg-mcp/types";

/**
 * Hook to render agent state as persistent status indicators in the chat.
 *
 * Subscribes to the RPG agent's internal state and renders compact
 * status bars based on currentActivity and gameSnapshot data.
 * No tool calls required -- driven purely by agent state changes.
 */
function useGameStateRender() {
  useCoAgentStateRender<AgentState>({
    name: "rpgAgent",
    render: ({ state, status }) => {
      if (!state) return null;

      const activity = state.currentActivity;
      const snapshot = state.gameSnapshot;

      // Combat round indicator
      if (activity === "resolving_combat" && snapshot?.combat?.active) {
        const combat = snapshot.combat;
        const currentName =
          combat.combatants.find((c) => c.id === combat.currentTurnId)?.name ??
          "...";

        return (
          <div className="my-2 px-3 py-2 bg-[var(--error)]/10 border border-[var(--error)]/30 rounded-none font-pixel">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--error)] uppercase tracking-wider">
                Combat - Round {combat.round}
              </span>
              <span className="text-xs text-[var(--error)]">
                Turn: {currentName}
              </span>
            </div>
          </div>
        );
      }

      // Agent thinking/generating indicator
      if (
        activity === "generating_content" ||
        activity === "narrating" ||
        activity === "resolving_action"
      ) {
        return (
          <div className="my-2 px-3 py-2 bg-[var(--primary)]/10 border border-[var(--primary)]/30 rounded-none animate-pulse">
            <span className="text-xs font-pixel text-[var(--primary)]">
              The GM contemplates...
            </span>
          </div>
        );
      }

      // Waiting for player input indicator
      if (activity === "awaiting_input") {
        return (
          <div className="my-2 px-3 py-2 bg-[var(--warning)]/10 border border-[var(--warning)]/30 rounded-none">
            <span className="text-xs font-pixel text-[var(--warning)]">
              Awaiting your decision...
            </span>
          </div>
        );
      }

      // Character summary when snapshot available and status is in-progress
      if (status === "inProgress" && snapshot?.characters?.length) {
        const playerChars = snapshot.characters.filter((c) => c.isPlayer);
        if (playerChars.length === 0) return null;

        return (
          <div className="my-2 px-3 py-2 bg-[var(--surface)] border border-[var(--foreground-muted)]/20 rounded-none font-pixel">
            <div className="flex flex-wrap gap-3">
              {playerChars.map((char) => (
                <CharacterSummary key={char.id} character={char} />
              ))}
            </div>
          </div>
        );
      }

      return null;
    },
  });
}

/**
 * Compact character HP/stress display for the state renderer
 */
function CharacterSummary({ character }: { character: CharacterSnapshot }) {
  const hpPct = character.maxHp > 0
    ? Math.round((character.hp / character.maxHp) * 100)
    : 100;

  const hpColor =
    hpPct > 60 ? "text-[var(--success)]" : hpPct > 30 ? "text-[var(--warning)]" : "text-[var(--error)]";

  return (
    <div className="flex items-center gap-2 text-xs">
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
        <span className="text-[var(--warning)]">
          [{character.conditions.join(", ")}]
        </span>
      )}
    </div>
  );
}

/**
 * Wrapper component that registers the agent state renderer.
 *
 * Mount alongside GameEventActions inside the CopilotKit provider.
 */
export function GameStateRenderer() {
  useGameStateRender();
  return null;
}
