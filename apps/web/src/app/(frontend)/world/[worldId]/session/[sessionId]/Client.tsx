"use client";

import { useParams, notFound } from "next/navigation";
import { CopilotProvider } from "@/app/providers";
import { SoloSessionContent } from "@/components/views";
import { GameSessionLayout } from "@/components/layouts";
import { GameStateProvider } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";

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
// Client Component
// ============================================================================

/**
 * GameSessionClient - Client component for the session page
 *
 * Handles all client-only logic including:
 * - Route param validation via useParams
 * - Context providers (CopilotProvider, EventBusProvider, GameStateProvider)
 * - SoloSessionContent rendering
 *
 * Layout hierarchy:
 * GameSessionLayout → providers → SoloSessionContent → SoloView → SplitLayout
 */
export default function GameSessionClient() {
  const params = useParams();
  const validated = validateRouteParams(params);

  // Trigger 404 for invalid params
  if (!validated) {
    notFound();
  }

  const { sessionId, worldId } = validated;

  return (
    <GameSessionLayout useSettings>
      <CopilotProvider sessionId={sessionId}>
        <EventBusProvider sessionId={sessionId}>
          <GameStateProvider sessionId={sessionId}>
              <SoloSessionContent
                sessionId={sessionId}
                worldId={worldId}
              />
          </GameStateProvider>
        </EventBusProvider>
      </CopilotProvider>
    </GameSessionLayout>
  );
}
