import React from "react";
import { HPBar, ConditionList } from "../../apps/web/src/components/game";
import type { CharacterSnapshot } from "@rpg-mcp/types";

/**
 * Shared character detail panel for player views
 */
export const CharacterDetailPanel = ({
  character,
  isMyTurn,
}: {
  character: CharacterSnapshot;
  isMyTurn: boolean;
}) => (
  <div className="p-4 bg-gray-800/50 rounded-lg border border-gray-700">
    <div className="flex items-center justify-between mb-3">
      <h2 className="text-lg font-medium text-blue-200">{character.name}</h2>
      {isMyTurn && (
        <span className="text-xs bg-yellow-500/20 text-yellow-400 px-2 py-1 rounded animate-pulse">
          YOUR TURN
        </span>
      )}
    </div>

    <div className="mb-3">
      <div className="text-xs text-gray-500 mb-1">Health</div>
      <HPBar current={character.hp} max={character.maxHp} />
    </div>

    {character.conditions.length > 0 && (
      <div>
        <div className="text-xs text-gray-500 mb-1">Conditions</div>
        <ConditionList conditions={character.conditions} />
      </div>
    )}
  </div>
);
