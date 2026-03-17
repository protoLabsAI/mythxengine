"use client";

import { ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { GameSnapshot } from "@rpg-mcp/types";
import { GameStateProvider } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { DialogProvider } from "@/contexts/DialogContext";

/**
 * Generate a valid UUID v4 with fallback for older browsers
 */
function generateSessionId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    // Fallback: generate a simple UUID v4
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}

/**
 * Full game session provider stack
 *
 * Hierarchy:
 * GameStateProvider > EventBusProvider > DialogProvider
 *
 * This provides:
 * - Game state management (characters, combat, time)
 * - Real-time event bus via WebSocket
 * - Dialog/modal queue system
 *
 * Note: CopilotKit provider has been removed. Chat is now handled by
 * useGameChat hook which uses AI SDK's useChat directly.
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
    <GameStateProvider sessionId={sessionId} initialSnapshot={initialSnapshot}>
      <EventBusProvider sessionId={sessionId}>
        <DialogProvider>{children}</DialogProvider>
      </EventBusProvider>
    </GameStateProvider>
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
