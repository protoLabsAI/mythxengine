"use client";

import { useParams, notFound } from "next/navigation";
import { SoloSessionContent } from "@/components/views";
import { GameSessionLayout } from "@/components/layouts";
import { GameStateProvider } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { ConfigSetupGate } from "@/components/settings";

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
// Client Component
// ============================================================================

/**
 * SoloSessionClient - Client component for the solo session page
 *
 * Handles all client-only logic including:
 * - Route param validation via useParams
 * - Context providers (EventBusProvider, GameStateProvider)
 * - SoloView rendering wrapped in GameSessionLayout
 *
 * Layout hierarchy:
 * ```
 * GameSessionLayout -> providers -> SoloView -> SplitLayout -> content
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
    <GameSessionLayout withSettings>
      <ConfigSetupGate requires="llm">
        <EventBusProvider sessionId={sessionId}>
          <GameStateProvider sessionId={sessionId}>
            <SoloSessionContent sessionId={sessionId} />
          </GameStateProvider>
        </EventBusProvider>
      </ConfigSetupGate>
    </GameSessionLayout>
  );
}
