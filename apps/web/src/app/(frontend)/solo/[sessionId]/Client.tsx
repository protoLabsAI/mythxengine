"use client";

import { useParams, notFound } from "next/navigation";
import { useCallback, useState } from "react";
import { CopilotProvider } from "@/app/providers";
import { ChatInterface } from "@/components/chat-interface";
import { SoloView } from "@/components/views";
import { GameStateProvider, useGameState } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { InterruptProvider } from "@/contexts/InterruptContext";
import type { QuickAction } from "@/components/game";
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
  const [loading, setLoading] = useState(false);

  // Get the first character as the player's character
  // In a real app, this would come from auth or session data
  const characters = Object.values(state.characters);
  const playerCharacter = characters[0];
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

  // Handle player action submission
  const handleAction = useCallback(
    async (action: string) => {
      setLoading(true);
      // In a real implementation, this would send to the AI agent
      console.log("[Solo] Player action:", action);
      // Simulate async processing
      setTimeout(() => setLoading(false), 1000);
    },
    []
  );

  // Handle quick action selection
  const handleQuickAction = useCallback(
    (action: QuickAction) => {
      setLoading(true);
      console.log("[Solo] Quick action:", action);
      setTimeout(() => setLoading(false), 1000);
    },
    []
  );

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
      loading={loading}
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
 * - SoloView rendering
 *
 * Layout:
 * - 2-column optimized for solo play
 * - Left sidebar: Own character, AI party, situation
 * - Right main: Chat/narrative, outcomes, action input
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
    <CopilotProvider sessionId={sessionId}>
      <EventBusProvider sessionId={sessionId}>
        <GameStateProvider sessionId={sessionId}>
          <InterruptProvider sessionId={sessionId}>
            <main className="h-screen bg-[var(--background)]">
              <SoloSessionContent sessionId={sessionId} />
            </main>
          </InterruptProvider>
        </GameStateProvider>
      </EventBusProvider>
    </CopilotProvider>
  );
}
