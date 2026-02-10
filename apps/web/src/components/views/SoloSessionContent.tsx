"use client";

import { useCallback, useState } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import type { AIPartyMember } from "@/components/game/AIPartyMemberCard";
import { ChatInterface } from "@/components/chat-interface";
import { SoloView } from "./SoloView";

// ============================================================================
// Loading and Error States
// ============================================================================

/**
 * Loading state component
 */
function LoadingState({ message }: { message: string }) {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
        <span className="text-[var(--foreground-muted)] text-sm font-pixel">
          {message}
        </span>
      </div>
    </div>
  );
}

/**
 * Error state component
 */
function ErrorState({ message, detail }: { message: string; detail?: string }) {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 max-w-md text-center p-6">
        <span className="text-[var(--destructive)] text-sm font-pixel">
          {message}
        </span>
        {detail && (
          <span className="text-[var(--foreground-muted)] text-xs">
            {detail}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Welcome/initial load state when no character is available yet
 */
function WelcomeState() {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 max-w-md text-center p-6">
        <span className="text-[var(--foreground)] text-sm font-pixel">
          Awaiting character creation...
        </span>
        <span className="text-[var(--foreground-muted)] text-xs">
          The game will begin once your character is ready.
        </span>
      </div>
    </div>
  );
}

// ============================================================================
// SoloSessionContent Props and Component
// ============================================================================

export interface SoloSessionContentProps {
  /** Session ID */
  sessionId: string;
  /** World ID (used for chat component context) */
  worldId?: string;
}

/**
 * SoloSessionContent - Shared component for stage-driven solo gameplay
 *
 * This component:
 * 1. Accesses GameStateContext to get session state
 * 2. Resolves the player's character ID (first non-NPC character)
 * 3. Builds the AI party list from remaining characters
 * 4. Handles player actions (command bar, quick actions)
 * 5. Renders SoloView with all appropriate props
 *
 * Used by:
 * - Solo route: /solo/[sessionId]
 * - Main session route: /world/[worldId]/session/[sessionId]
 *
 * Handles the no-character-yet case gracefully (shows welcome state).
 */
export function SoloSessionContent({
  sessionId,
  worldId = "solo",
}: SoloSessionContentProps) {
  const { state } = useGameState();
  const [actionLoading, setActionLoading] = useState(false);

  // All hooks must be called before any conditional returns (Rules of Hooks)
  const handleAction = useCallback(
    async (action: string) => {
      setActionLoading(true);
      // In a real implementation, this would send to the AI agent
      console.log("[SoloSessionContent] Player action:", action);
      // Simulate async processing
      setTimeout(() => setActionLoading(false), 1000);
    },
    []
  );

  const handleQuickAction = useCallback(
    (actionId: string) => {
      setActionLoading(true);
      console.log("[SoloSessionContent] Quick action:", actionId);
      setTimeout(() => setActionLoading(false), 1000);
    },
    []
  );

  // Show loading state while game state is being fetched
  if (state.isLoading) {
    return <LoadingState message="Loading session..." />;
  }

  // Show error state if loading failed
  if (state.error) {
    return <ErrorState message="Failed to load session" detail={state.error} />;
  }

  // Get the first player character (isPlayer: true)
  // Fall back to first character if no player flag is set
  const characters = state.characters;
  const playerCharacter = characters.find((c) => c.isPlayer) ?? characters[0];

  // If no characters exist yet (new session before character creation),
  // show welcome state instead of crashing
  if (!playerCharacter) {
    return <WelcomeState />;
  }

  const characterId = playerCharacter.id;

  // Build AI party from other characters
  const aiParty: AIPartyMember[] = characters
    .filter((char) => char.id !== characterId)
    .slice(0, 3) // Max 3 AI party members
    .map((char) => ({
      id: char.id,
      name: char.name,
      hp: char.hp,
      maxHp: char.maxHp,
      conditions: char.conditions ?? [],
      isPlayer: false,
      stress: char.stress,
      aiPersonality: "helpful", // Default personality
    }));

  // Get current scene info from state (placeholder for now)
  const sceneSummary = undefined; // TODO: Add scene tracking to GameState

  return (
    <SoloView
      sessionId={sessionId}
      characterId={characterId}
      aiParty={aiParty}
      chatComponent={
        <ChatInterface
          worldId={worldId}
          sessionId={sessionId}
        />
      }
      onAction={handleAction}
      onQuickAction={handleQuickAction}
      sceneSummary={sceneSummary}
      location={undefined} // TODO: Add location tracking to GameState
      loading={actionLoading}
    />
  );
}
