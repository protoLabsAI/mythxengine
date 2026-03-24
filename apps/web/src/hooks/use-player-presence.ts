"use client";

import { useState, useEffect } from "react";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type { PresenceStatus } from "@/components/multiplayer/PresenceIndicator";

// ---- Types ------------------------------------------------------------------

export interface PlayerPresenceEntry {
  playerId: string;
  playerName: string;
  status: PresenceStatus;
}

interface PresenceEventPayload {
  playerId: string;
  playerName: string;
  status: PresenceStatus;
  lastActiveAt: number;
}

// ---- Hook -------------------------------------------------------------------

/**
 * usePlayerPresence — tracks connected players for a session via WebSocket events.
 *
 * Subscribes to the `session:${sessionId}:connection` channel and maintains
 * a map of players keyed by playerId with their current presence status.
 *
 * Event handling:
 *   - player_joined → marks player online (adds if not already tracked)
 *   - player_idle   → updates status to idle for known players
 *   - player_left   → updates status to offline for known players
 *
 * @param sessionId - The session to track presence for
 * @returns Array of tracked players with their current presence status
 */
export function usePlayerPresence(sessionId: string): PlayerPresenceEntry[] {
  const { subscribe, isConnected } = useEventBusContext();
  const [players, setPlayers] = useState<Map<string, PlayerPresenceEntry>>(
    () => new Map()
  );

  useEffect(() => {
    if (!isConnected || !sessionId) return;

    const channel = `session:${sessionId}:connection`;

    const unsubscribe = subscribe<PresenceEventPayload>(channel, (event) => {
      const { playerId, playerName } = event.payload;

      setPlayers((prev) => {
        const next = new Map(prev);

        switch (event.type) {
          case "player_joined":
            // Add or restore player as online
            next.set(playerId, { playerId, playerName, status: "online" });
            break;
          case "player_idle":
            // Only update if player is already tracked
            if (next.has(playerId)) {
              next.set(playerId, { playerId, playerName, status: "idle" });
            }
            break;
          case "player_left":
            // Mark offline so the dot goes gray (don't remove from list)
            if (next.has(playerId)) {
              next.set(playerId, { playerId, playerName, status: "offline" });
            }
            break;
        }

        return next;
      });
    });

    return unsubscribe;
  }, [sessionId, isConnected, subscribe]);

  return Array.from(players.values());
}
