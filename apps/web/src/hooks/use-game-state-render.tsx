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
          <div className="my-2 px-3 py-2 bg-red-900/20 border border-red-500/30 rounded-none font-pixel">
            <div className="flex items-center justify-between">
              <span className="text-xs text-red-400 uppercase tracking-wider">
                Combat - Round {combat.round}
              </span>
              <span className="text-xs text-red-300">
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
          <div className="my-2 px-3 py-2 bg-purple-900/20 border border-purple-500/30 rounded-none animate-pulse">
            <span className="text-xs font-pixel text-purple-400">
              The GM contemplates...
            </span>
          </div>
        );
      }

      // Waiting for player input indicator
      if (activity === "awaiting_input") {
        return (
          <div className="my-2 px-3 py-2 bg-amber-900/20 border border-amber-500/30 rounded-none">
            <span className="text-xs font-pixel text-amber-400">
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
          <div className="my-2 px-3 py-2 bg-slate-900/30 border border-slate-500/20 rounded-none font-pixel">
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
    hpPct > 60 ? "text-green-400" : hpPct > 30 ? "text-yellow-400" : "text-red-400";

  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-slate-300">{character.name}</span>
      <span className={hpColor}>
        {character.hp}/{character.maxHp} HP
      </span>
      {character.stress && (
        <span className="text-violet-400">
          {character.stress.current}/{character.stress.max} Stress
        </span>
      )}
      {character.conditions.length > 0 && (
        <span className="text-orange-400">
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
