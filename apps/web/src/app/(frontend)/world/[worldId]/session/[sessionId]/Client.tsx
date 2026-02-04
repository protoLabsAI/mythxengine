"use client";

import { useParams, notFound } from "next/navigation";
import { CopilotProvider } from "@/app/providers";
import { ChatInterface } from "@/components/chat-interface";
import { ViewRouter } from "@/components/views";
import { GameSessionLayout } from "@/components/layouts";
import { GameStateProvider } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { InterruptProvider } from "@/contexts/InterruptContext";
import { StageProvider } from "@/contexts/StageContext";
import { useGameEventActions, useAgentEventConsumer, useGameStateSync } from "@/hooks";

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
 * - ViewRouter rendering
 *
 * Renders the appropriate view (GM, Player, Shared) based on role.
 * Currently hardcoded to "gm" role until auth is implemented.
 *
 * Layout:
 * - Left sidebar: Characters, combat, clocks
 * - Center: Chat interface
 * - Right sidebar: OutcomePanel + GMToolsPanel (or just OutcomePanel for player/shared)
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
            <StageProvider>
              <InterruptProvider sessionId={sessionId}>
                <GameEventActionsRegistrar sessionId={sessionId} />
                <ViewRouter
                  viewRole="gm" // Hardcoded for now until auth is added
                  sessionId={sessionId}
                  worldId={worldId}
                  chatComponent={
                    <ChatInterface worldId={worldId} sessionId={sessionId} />
                  }
                />
              </InterruptProvider>
            </StageProvider>
          </GameStateProvider>
        </EventBusProvider>
      </CopilotProvider>
    </GameSessionLayout>
  );
}

/**
 * Registers CopilotKit frontend actions and event consumer.
 * Must be rendered inside CopilotProvider, EventBusProvider, and GameStateProvider.
 */
function GameEventActionsRegistrar({ sessionId }: { sessionId: string }) {
  // Register frontend actions for the agent to call
  useGameEventActions();
  // Consume pendingEvents from agent state and dispatch to GameStateContext
  useAgentEventConsumer();
  // Subscribe to WebSocket events for real-time state sync
  useGameStateSync(sessionId);
  return null;
}
