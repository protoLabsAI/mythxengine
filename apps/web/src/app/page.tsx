"use client";

import { useCoAgent, useCopilotAction, useCopilotReadable } from "@copilotkit/react-core";
import { CopilotKitCSSProperties, CopilotSidebar } from "@copilotkit/react-ui";
import { useState, useMemo } from "react";
import type {
  RPGAgentState,
  GameSnapshot,
  CharacterSnapshot,
  CombatSnapshot,
  DiceRollProps,
  THEME,
} from "./types";

// ============================================================================
// Main Page Component
// ============================================================================

export default function RPGPage() {
  return (
    <main
      style={
        {
          "--copilot-kit-primary-color": "#8b5cf6",
        } as CopilotKitCSSProperties
      }
    >
      <GameInterface />
      <CopilotSidebar
        clickOutsideToClose={false}
        defaultOpen={true}
        labels={{
          title: "Game Master",
          initial:
            "Welcome, adventurer! I am your AI Game Master.\n\n" +
            "I can help you:\n" +
            "- Create characters and start adventures\n" +
            "- Run combat encounters with dice rolls\n" +
            "- Roleplay NPCs and describe scenes\n" +
            "- Track time, conditions, and inventory\n\n" +
            "What would you like to do? You can say things like:\n" +
            '- "Create a warrior character named Kira"\n' +
            '- "Start a new adventure in a haunted castle"\n' +
            '- "Roll a d20 to check for traps"',
        }}
      />
    </main>
  );
}

// ============================================================================
// Game Interface
// ============================================================================

function GameInterface() {
  // Sync state with the agent
  const { state } = useCoAgent<RPGAgentState>({
    name: "rpgAgent",
    initialState: {
      sessionId: null,
      worldPackId: null,
      gameSnapshot: null,
      initialized: false,
    },
  });

  // Make game snapshot readable by the agent
  useCopilotReadable({
    description: "Current game state including characters, combat, and time",
    value: state.gameSnapshot,
  });

  // Frontend action: Roll dice with visual feedback
  useCopilotAction({
    name: "rollDice",
    description: "Roll dice and display the result visually",
    available: "disabled", // Agent handles the actual roll, this is for display
    parameters: [
      { name: "expression", type: "string", required: true },
      { name: "total", type: "number", required: true },
      { name: "breakdown", type: "string", required: false },
    ],
    render: ({ args }) => (
      <DiceRollDisplay
        expression={args.expression ?? "d20"}
        total={args.total ?? 0}
        breakdown={args.breakdown}
      />
    ),
  });

  // Frontend action: Display character sheet
  useCopilotAction({
    name: "showCharacterSheet",
    description: "Display a character's full details",
    available: "disabled",
    parameters: [
      { name: "characterId", type: "string", required: true },
    ],
    render: ({ args }) => {
      const character = state.gameSnapshot?.characters.find(
        (c) => c.id === args.characterId
      );
      if (!character) return <div>Character not found</div>;
      return <CharacterSheet character={character} />;
    },
  });

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 p-4">
      <div className="max-w-4xl mx-auto space-y-4">
        {/* Header */}
        <GameHeader gameSnapshot={state.gameSnapshot} />

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Characters Panel */}
          <div className="lg:col-span-2">
            <CharactersPanel
              characters={state.gameSnapshot?.characters ?? []}
              combat={state.gameSnapshot?.combat}
            />
          </div>

          {/* Side Panel */}
          <div className="space-y-4">
            {/* Combat Tracker */}
            {state.gameSnapshot?.combat?.active && (
              <CombatTracker combat={state.gameSnapshot.combat} />
            )}

            {/* Quick Info */}
            <QuickInfoPanel gameSnapshot={state.gameSnapshot} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Header Component
// ============================================================================

function GameHeader({ gameSnapshot }: { gameSnapshot: GameSnapshot | null }) {
  const timeDisplay = gameSnapshot?.time.formatted ?? "Not started";
  const sessionId = gameSnapshot?.sessionId ?? "No session";

  return (
    <header className="bg-gray-800 rounded-lg p-4 flex items-center justify-between">
      <div>
        <h1 className="text-2xl font-bold text-purple-400">RPG MCP</h1>
        <p className="text-gray-400 text-sm">AI Game Master</p>
      </div>
      <div className="text-right">
        <div className="text-lg font-mono text-amber-400">{timeDisplay}</div>
        <div className="text-xs text-gray-500">{sessionId}</div>
      </div>
    </header>
  );
}

// ============================================================================
// Characters Panel
// ============================================================================

function CharactersPanel({
  characters,
  combat,
}: {
  characters: CharacterSnapshot[];
  combat: CombatSnapshot | null | undefined;
}) {
  if (characters.length === 0) {
    return (
      <div className="bg-gray-800 rounded-lg p-6 text-center">
        <div className="text-gray-400 mb-2">No characters yet</div>
        <p className="text-sm text-gray-500">
          Ask the Game Master to create a character for you!
        </p>
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <h2 className="text-lg font-semibold mb-4 text-purple-300">Characters</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {characters.map((character) => (
          <CharacterCard
            key={character.id}
            character={character}
            isCurrentTurn={combat?.currentTurnId === character.id}
          />
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// Character Card
// ============================================================================

function CharacterCard({
  character,
  isCurrentTurn,
}: {
  character: CharacterSnapshot;
  isCurrentTurn?: boolean;
}) {
  const hpPercent = (character.hp / character.maxHp) * 100;
  const hpColor =
    hpPercent > 50 ? "bg-green-500" : hpPercent > 25 ? "bg-yellow-500" : "bg-red-500";

  return (
    <div
      className={`bg-gray-700 rounded-lg p-3 ${
        isCurrentTurn ? "ring-2 ring-amber-400" : ""
      } ${character.isPlayer ? "border-l-4 border-purple-500" : ""}`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-medium">{character.name}</span>
        {isCurrentTurn && (
          <span className="text-xs bg-amber-500 text-black px-2 py-0.5 rounded">
            Turn
          </span>
        )}
      </div>

      {/* HP Bar */}
      <div className="mb-2">
        <div className="flex justify-between text-xs text-gray-400 mb-1">
          <span>HP</span>
          <span>
            {character.hp}/{character.maxHp}
          </span>
        </div>
        <div className="h-2 bg-gray-600 rounded-full overflow-hidden">
          <div
            className={`h-full ${hpColor} transition-all duration-300`}
            style={{ width: `${hpPercent}%` }}
          />
        </div>
      </div>

      {/* Conditions */}
      {character.conditions.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {character.conditions.map((condition, i) => (
            <span
              key={i}
              className="text-xs bg-red-900 text-red-200 px-1.5 py-0.5 rounded"
            >
              {condition}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Character Sheet (Modal Content)
// ============================================================================

function CharacterSheet({ character }: { character: CharacterSnapshot }) {
  return (
    <div className="bg-gray-800 rounded-lg p-4 my-2 border border-purple-500">
      <h3 className="text-lg font-bold text-purple-300 mb-2">{character.name}</h3>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <span className="text-gray-400">HP:</span>{" "}
          <span className="text-green-400">
            {character.hp}/{character.maxHp}
          </span>
        </div>
        <div>
          <span className="text-gray-400">Type:</span>{" "}
          <span>{character.isPlayer ? "Player" : "NPC"}</span>
        </div>
      </div>
      {character.conditions.length > 0 && (
        <div className="mt-2">
          <span className="text-gray-400 text-sm">Conditions:</span>
          <div className="flex flex-wrap gap-1 mt-1">
            {character.conditions.map((c, i) => (
              <span key={i} className="text-xs bg-red-900 text-red-200 px-2 py-0.5 rounded">
                {c}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Combat Tracker
// ============================================================================

function CombatTracker({ combat }: { combat: CombatSnapshot }) {
  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-semibold text-red-400">Combat</h2>
        <span className="text-sm bg-red-900 text-red-200 px-2 py-0.5 rounded">
          Round {combat.round}
        </span>
      </div>

      <div className="space-y-2">
        {combat.combatants.map((combatant) => {
          const isCurrent = combatant.id === combat.currentTurnId;
          const hpPercent = (combatant.hp / combatant.maxHp) * 100;

          return (
            <div
              key={combatant.id}
              className={`flex items-center gap-2 p-2 rounded ${
                isCurrent ? "bg-amber-900/30 ring-1 ring-amber-500" : "bg-gray-700"
              }`}
            >
              <span className="text-xs text-gray-500 w-6">{combatant.initiative}</span>
              <span
                className={`flex-1 truncate ${
                  combatant.isEnemy ? "text-red-300" : "text-gray-100"
                }`}
              >
                {combatant.name}
              </span>
              <span className="text-xs">
                {combatant.hp}/{combatant.maxHp}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// Quick Info Panel
// ============================================================================

function QuickInfoPanel({ gameSnapshot }: { gameSnapshot: GameSnapshot | null }) {
  if (!gameSnapshot) {
    return (
      <div className="bg-gray-800 rounded-lg p-4">
        <h2 className="text-lg font-semibold text-gray-400 mb-2">Session Info</h2>
        <p className="text-sm text-gray-500">Start a conversation with the GM to begin!</p>
      </div>
    );
  }

  const playerCount = gameSnapshot.characters.filter((c) => c.isPlayer).length;
  const npcCount = gameSnapshot.characters.length - playerCount;

  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <h2 className="text-lg font-semibold text-gray-400 mb-3">Session Info</h2>
      <div className="space-y-2 text-sm">
        <InfoRow label="World" value={gameSnapshot.worldPackId ?? "None"} />
        <InfoRow label="Players" value={playerCount.toString()} />
        <InfoRow label="NPCs" value={npcCount.toString()} />
        <InfoRow
          label="Combat"
          value={gameSnapshot.combat?.active ? "Active" : "None"}
          highlight={gameSnapshot.combat?.active}
        />
      </div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex justify-between">
      <span className="text-gray-500">{label}</span>
      <span className={highlight ? "text-red-400" : "text-gray-300"}>{value}</span>
    </div>
  );
}

// ============================================================================
// Dice Roll Display
// ============================================================================

function DiceRollDisplay({ expression, total, breakdown }: DiceRollProps) {
  return (
    <div className="bg-gray-800 rounded-lg p-4 my-2 border border-amber-500">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-gray-400 text-sm">Rolling</span>
          <span className="ml-2 font-mono text-amber-400">{expression}</span>
        </div>
        <div className="text-3xl font-bold text-amber-300">{total}</div>
      </div>
      {breakdown && (
        <div className="text-xs text-gray-500 mt-1 font-mono">{breakdown}</div>
      )}
    </div>
  );
}
