"use client";

import type { AgentSubscriber } from "@ag-ui/client";
import { useParams, notFound } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import { CopilotProvider, useNewSession } from "../../../../providers";
import { ChatInterface } from "../../../../../components/chat-interface";
import { useRpgAgent } from "../../../../../hooks";
import type {
  CharacterSnapshot,
  CombatSnapshot,
  TimeSnapshot,
  GameSnapshot,
  AgentState,
} from "@rpg-mcp/types";

// Re-export from shared types (avoid duplicate interface)
type RPGAgentState = AgentState;

// ============================================================================
// Route Param Validation
// ============================================================================

/**
 * Validate and extract route params
 * Returns null if params are invalid, triggering 404
 */
function validateRouteParams(params: ReturnType<typeof useParams>): {
  sessionId: string;
  worldId: string;
} | null {
  const sessionId = params.sessionId;
  const worldId = params.worldId;

  // Validate both params exist and are non-empty strings
  if (
    typeof sessionId !== "string" ||
    typeof worldId !== "string" ||
    !sessionId.trim() ||
    !worldId.trim()
  ) {
    return null;
  }

  return { sessionId, worldId };
}

// ============================================================================
// Main Page Component
// ============================================================================

export default function GameSessionPage() {
  const params = useParams();
  const validated = validateRouteParams(params);

  // Trigger 404 for invalid params
  if (!validated) {
    notFound();
  }

  const { sessionId, worldId } = validated;

  return (
    <CopilotProvider sessionId={sessionId}>
      <main className="h-screen bg-gray-900">
        <GameInterface worldId={worldId} sessionId={sessionId} />
      </main>
    </CopilotProvider>
  );
}

// ============================================================================
// Game Interface
// ============================================================================

function GameInterface({
  worldId,
  sessionId,
}: {
  worldId: string;
  sessionId: string;
}) {
  // Pre-loaded session data from API
  const [preloadedSnapshot, setPreloadedSnapshot] = useState<GameSnapshot | null>(null);
  const [sessionName, setSessionName] = useState<string | null>(null);

  // Function to load session state from API
  const loadSession = useCallback(async (signal?: AbortSignal) => {
    try {
      console.log("[GameInterface] Loading session from API...");
      const response = await fetch(`/api/sessions/${sessionId}`, { signal });
      if (response.ok) {
        const data = await response.json();
        console.log("[GameInterface] Loaded session:", data.gameSnapshot?.characters?.length ?? 0, "characters");
        if (data.gameSnapshot) {
          setPreloadedSnapshot(data.gameSnapshot);
        }
        if (data.session?.name) {
          setSessionName(data.session.name);
        }
      }
    } catch (err) {
      // Ignore abort errors (component unmounted)
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      console.error("Failed to load session:", err);
    }
  }, [sessionId]);

  // Load session data on mount with cleanup
  useEffect(() => {
    const abortController = new AbortController();
    loadSession(abortController.signal);

    return () => {
      abortController.abort();
    };
  }, [loadSession]);

  // Access the RPG agent with session binding
  const { agent, error } = useRpgAgent(sessionId, worldId);

  // Subscribe to agent runs - ALWAYS refetch state from API after run completes
  // This is more reliable than CopilotKit's state sync (see known-issues.md)
  useEffect(() => {
    if (!agent || error) return;

    const subscriber: AgentSubscriber = {
      onRunFinalized: () => {
        console.log("[GameInterface] Agent run finalized, refetching state from API...");
        // Always refetch from API - most reliable pattern
        // No signal needed here since this is event-driven, not mount-driven
        loadSession();
      },
    };

    const { unsubscribe } = agent.subscribe(subscriber);
    console.log("[GameInterface] Subscribed to agent onRunFinalized");

    return unsubscribe;
  }, [agent, error, loadSession]);

  // Use API-loaded snapshot (not agent.state - unreliable for custom fields)
  const gameSnapshot = preloadedSnapshot;

  // Show error state if validation failed
  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-gray-900">
        <div className="text-center">
          <h1 className="text-xl font-bold text-red-400 mb-2">Error</h1>
          <p className="text-red-300">{error.message}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <GameHeader
        worldId={worldId}
        sessionId={sessionId}
        sessionName={sessionName}
        gameSnapshot={gameSnapshot}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Game State Panel - Left Side */}
        <div className="w-80 flex-shrink-0 overflow-y-auto p-4 space-y-4 border-r border-gray-700">
          {/* Characters Panel */}
          <CharactersPanel
            characters={gameSnapshot?.characters ?? []}
            combat={gameSnapshot?.combat}
          />

          {/* Combat Tracker */}
          {gameSnapshot?.combat?.active && (
            <CombatTracker combat={gameSnapshot.combat} />
          )}

          {/* Quick Info */}
          <QuickInfoPanel gameSnapshot={gameSnapshot} />
        </div>

        {/* Chat Interface - Right Side (flex-1 to fill remaining space) */}
        <div className="flex-1 flex flex-col p-4">
          <ChatInterface
            worldId={worldId}
            sessionId={sessionId}
          />
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Header Component
// ============================================================================

function GameHeader({
  worldId,
  sessionId,
  sessionName,
  gameSnapshot,
}: {
  worldId: string;
  sessionId: string;
  sessionName: string | null;
  gameSnapshot: GameSnapshot | null;
}) {
  const timeDisplay = gameSnapshot?.time.formatted ?? "Not started";
  const newSession = useNewSession(worldId);
  const displaySessionId = `${sessionId.slice(0, 8)}...`;
  const displayName = sessionName ?? displaySessionId;

  return (
    <header className="bg-gray-800 px-4 py-3 border-b border-gray-700 flex-shrink-0">
      {/* Breadcrumb */}
      <nav className="text-xs text-gray-500 mb-2">
        <Link href="/" className="hover:text-purple-400">
          Home
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/world/${worldId}`} className="hover:text-purple-400">
          {worldId === "quick-start" ? "Quick Start" : worldId}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-gray-400" title={sessionId}>{displayName}</span>
      </nav>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-purple-400">{displayName}</h1>
          <p className="text-gray-500 text-sm">{worldId}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-lg font-mono text-amber-400">{timeDisplay}</div>
            <div className="text-xs text-gray-500" title={sessionId}>
              {displaySessionId}
            </div>
          </div>
          <button
            type="button"
            onClick={newSession}
            className="px-3 py-1.5 text-sm bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors"
            title="Start a new session"
          >
            New Session
          </button>
        </div>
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
      <div className="bg-gray-800 rounded-lg p-4 text-center">
        <div className="text-gray-400 mb-2">No characters yet</div>
        <p className="text-sm text-gray-500">
          Ask the Game Master to create a character!
        </p>
      </div>
    );
  }

  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <h2 className="text-sm font-semibold mb-3 text-purple-300">Characters</h2>
      <div className="space-y-2">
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
  // Guard against divide-by-zero: treat zero/invalid maxHp as 1
  const safeMaxHp = character.maxHp > 0 ? character.maxHp : 1;
  // Calculate hpPercent and clamp to 0-100 range to ensure finite value
  const hpPercent = Math.max(0, Math.min(100, (character.hp / safeMaxHp) * 100));
  const hpColor =
    hpPercent > 50
      ? "bg-green-500"
      : hpPercent > 25
        ? "bg-yellow-500"
        : "bg-red-500";

  return (
    <div
      className={`bg-gray-700 rounded-lg p-3 ${
        isCurrentTurn ? "ring-2 ring-amber-400" : ""
      } ${character.isPlayer ? "border-l-4 border-purple-500" : ""}`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-medium text-sm">{character.name}</span>
        {isCurrentTurn && (
          <span className="text-xs bg-amber-500 text-black px-2 py-0.5 rounded">
            Turn
          </span>
        )}
      </div>

      {/* HP Bar */}
      <div>
        <div className="flex justify-between text-xs text-gray-400 mb-1">
          <span>HP</span>
          <span>
            {character.hp}/{character.maxHp}
          </span>
        </div>
        <div className="h-1.5 bg-gray-600 rounded-full overflow-hidden">
          <div
            className={`h-full ${hpColor} transition-all duration-300`}
            style={{ width: `${hpPercent}%` }}
          />
        </div>
      </div>

      {/* Conditions */}
      {character.conditions.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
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
// Combat Tracker
// ============================================================================

function CombatTracker({ combat }: { combat: CombatSnapshot }) {
  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-red-400">Combat</h2>
        <span className="text-xs bg-red-900 text-red-200 px-2 py-0.5 rounded">
          Round {combat.round}
        </span>
      </div>

      <div className="space-y-1">
        {combat.combatants.map((combatant) => {
          const isCurrent = combatant.id === combat.currentTurnId;
          
          // Guard against divide-by-zero: check maxHp > 0 before computing percentage
          const hpPercent = combatant.maxHp > 0
            ? Math.max(0, Math.min(100, (combatant.hp / combatant.maxHp) * 100))
            : 0;

          return (
            <div
              key={combatant.id}
              className={`flex items-center gap-2 p-2 rounded text-sm ${
                isCurrent ? "bg-amber-900/30 ring-1 ring-amber-500" : "bg-gray-700"
              }`}
            >
              <span className="text-xs text-gray-500 w-5">
                {combatant.initiative}
              </span>
              <span
                className={`flex-1 truncate ${
                  combatant.isEnemy ? "text-red-300" : "text-gray-100"
                }`}
              >
                {combatant.name}
              </span>
              <div className="flex items-center gap-1">
                <span className="text-xs w-12 text-right">
                  {combatant.hp}/{combatant.maxHp}
                </span>
                <div className="w-12 h-1.5 bg-gray-600 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      hpPercent > 50 ? "bg-green-500" : hpPercent > 25 ? "bg-yellow-500" : "bg-red-500"
                    }`}
                    style={{ width: `${hpPercent}%` }}
                  />
                </div>
              </div>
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
        <h2 className="text-sm font-semibold text-gray-400 mb-2">Session Info</h2>
        <p className="text-sm text-gray-500">
          Loading session data...
        </p>
      </div>
    );
  }

  const playerCount = gameSnapshot.characters.filter((c) => c.isPlayer).length;
  const npcCount = gameSnapshot.characters.length - playerCount;

  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <h2 className="text-sm font-semibold text-gray-400 mb-3">Session Info</h2>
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
