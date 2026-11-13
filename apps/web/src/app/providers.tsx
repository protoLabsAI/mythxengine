"use client";

import { ReactNode } from "react";
import type { GameSnapshot } from "@mythxengine/types";
import { GameStateProvider } from "@/contexts/GameStateContext";
import { EventBusProvider } from "@/contexts/EventBusContext";
import { DialogProvider } from "@/contexts/DialogContext";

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
 * Chat is handled by useGameChat hook which uses AI SDK's useChat directly.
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
