"use client";

import { CopilotKit } from "@copilotkit/react-core";
import { ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { GameSnapshot } from "@rpg-mcp/types";
import { GameStateProvider } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { DialogProvider } from "@/contexts/DialogContext";
import { InterruptProvider } from "@/contexts/InterruptContext";
import { GameEventActions } from "@/hooks/use-game-event-actions";
import { GameStateRenderer } from "@/hooks/use-game-state-render";

/**
 * Generate a valid UUID v4 with fallback for older browsers
 */
function generateSessionId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    // Fallback: generate a simple UUID v4
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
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
      <GameEventActions />
      <GameStateRenderer />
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
