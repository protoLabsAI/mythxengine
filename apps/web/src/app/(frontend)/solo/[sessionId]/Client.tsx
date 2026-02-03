"use client";

import { useParams, notFound } from "next/navigation";
import { useCallback, useState } from "react";
import { CopilotProvider } from "@/app/providers";
import { ChatInterface } from "@/components/chat-interface";
import { SoloView } from "@/components/views";
import { GameSessionLayout } from "@/components/layouts";
import { GameStateProvider, useGameState } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { InterruptProvider } from "@/contexts/InterruptContext";
import { StageProvider } from "@/contexts/StageContext";
import type { AIPartyMember } from "@/components/game/AIPartyMemberCard";

// ============================================================================
// Route Param Validation
// ============================================================================

/**
 * Validate and extract route params
 * Returns null if params are invalid, triggering 404
 */
function validateRouteParams(params: ReturnType<typeof useParams>): {
  sessionId: string;
} | null {
  const sessionId = params.sessionId;

  // Validate sessionId exists and is a non-empty string
  if (typeof sessionId !== "string" || !sessionId.trim()) {
    return null;
  }

  return { sessionId };
}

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

// ============================================================================
// Solo Session Content (with game state access)
// ============================================================================

interface SoloSessionContentProps {
  sessionId: string;
}

/**
 * Inner component that has access to GameStateContext
 */
function SoloSessionContent({ sessionId }: SoloSessionContentProps) {
  const { state } = useGameState();
  const [actionLoading, setActionLoading] = useState(false);

  // All hooks must be called before any conditional returns (Rules of Hooks)
  const handleAction = useCallback(
    async (action: string) => {
      setActionLoading(true);
      // In a real implementation, this would send to the AI agent
      console.log("[Solo] Player action:", action);
      // Simulate async processing
      setTimeout(() => setActionLoading(false), 1000);
    },
    []
  );

  const handleQuickAction = useCallback(
    (actionId: string) => {
      setActionLoading(true);
      console.log("[Solo] Quick action:", actionId);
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
  const playerCharacter = characters.find(c => c.isPlayer) ?? characters[0];
  const characterId = playerCharacter?.id ?? "";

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
          worldId="solo" // Solo mode uses a generic world context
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

// ============================================================================
// Client Component
// ============================================================================

/**
 * SoloSessionClient - Client component for the solo session page
 *
 * Handles all client-only logic including:
 * - Route param validation via useParams
 * - Context providers (CopilotProvider, EventBusProvider, GameStateProvider)
 * - SoloView rendering wrapped in GameSessionLayout
 *
 * Layout hierarchy:
 * ```
 * GameSessionLayout → providers → SoloView → SplitLayout → content
 * ```
 */
export default function SoloSessionClient() {
  const params = useParams();
  const validated = validateRouteParams(params);

  // Trigger 404 for invalid params
  if (!validated) {
    notFound();
  }

  const { sessionId } = validated;

  return (
    <GameSessionLayout
      preset="standard"
      screenEffect="scanlines"
      frameVariant="simple"
    >
      <CopilotProvider sessionId={sessionId}>
        <EventBusProvider sessionId={sessionId}>
          <GameStateProvider sessionId={sessionId}>
            <StageProvider>
              <InterruptProvider sessionId={sessionId}>
                <SoloSessionContent sessionId={sessionId} />
              </InterruptProvider>
            </StageProvider>
          </GameStateProvider>
        </EventBusProvider>
      </CopilotProvider>
    </GameSessionLayout>
  );
}
