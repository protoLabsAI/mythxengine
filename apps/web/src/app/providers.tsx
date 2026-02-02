"use client";

import { CopilotKit } from "@copilotkit/react-core";
import { ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { GameSnapshot } from "@rpg-mcp/types";
import { GameStateProvider } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { DialogProvider } from "@/contexts/DialogContext";
import { InterruptProvider } from "@/contexts/InterruptContext";

/**
 * Generate a valid UUID v4
 */
function generateSessionId(): string {
  return crypto.randomUUID();
}

/**
 * CopilotKit provider with session-based threadId
 */
export function CopilotProvider({
  children,
  sessionId,
}: {
  children: ReactNode;
  sessionId: string;
}) {
  console.log("[CopilotProvider] Rendering with threadId:", sessionId);

  return (
    <CopilotKit
      runtimeUrl="/api/copilotkit"
      agent="rpgAgent"
      threadId={sessionId}
    >
      {children}
    </CopilotKit>
  );
}

/**
 * Full game session provider stack
 *
 * Hierarchy:
 * CopilotProvider > GameStateProvider > EventBusProvider > DialogProvider > InterruptProvider
 *
 * This provides:
 * - CopilotKit agent integration
 * - Game state management (characters, combat, time)
 * - Real-time event bus via WebSocket
 * - Dialog/modal queue system
 * - Agent interrupt handling for player input
 */
export function GameSessionProvider({
  children,
  sessionId,
  initialSnapshot,
}: {
  children: ReactNode;
  sessionId: string;
  initialSnapshot?: GameSnapshot;
}) {
  return (
    <CopilotProvider sessionId={sessionId}>
      <GameStateProvider sessionId={sessionId} initialSnapshot={initialSnapshot}>
        <EventBusProvider sessionId={sessionId}>
          <DialogProvider>
            <InterruptProvider sessionId={sessionId}>
              {children}
            </InterruptProvider>
          </DialogProvider>
        </EventBusProvider>
      </GameStateProvider>
    </CopilotProvider>
  );
}

/**
 * Hook to start a new session (generates new UUID and navigates)
 */
export function useNewSession(worldId: string) {
  const router = useRouter();

  return () => {
    const newSessionId = generateSessionId();
    router.push(`/world/${worldId}/session/${newSessionId}`);
  };
}
