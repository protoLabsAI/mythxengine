"use client";

import { useState, useEffect, useCallback } from "react";
import { cn } from "@/lib/utils";
import { useEventBusContext } from "@/contexts/EventBusContext";

interface PCEntry {
  id: string;
  name: string;
  role: string;
  controlType: "human" | "ai";
  status: string;
  characterId: string | null;
}

export interface PCControlPanelProps {
  sessionId: string;
  /** @deprecated No longer used — panel is embedded in drawer */
  onClose?: () => void;
  className?: string;
}

/**
 * PCControlPanel — Simple AI/Player toggle for each party member.
 * Shows a toggle switch per non-GM character. Flipping the switch
 * calls the switch-control API to change controlType.
 *
 * AI-controlled members also show an "Invite" button that copies a
 * pre-filled join URL to the clipboard.
 */
export function PCControlPanel({ sessionId, className }: PCControlPanelProps) {
  const [players, setPlayers] = useState<PCEntry[]>([]);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { subscribe, isConnected } = useEventBusContext();

  const fetchPlayers = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/switch-control`);
      if (!res.ok) return;
      const data = (await res.json()) as { players: PCEntry[]; joinCode: string | null };
      setPlayers(data.players);
      setJoinCode(data.joinCode ?? null);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    fetchPlayers();
  }, [fetchPlayers]);

  // Refresh on PLAYER_UPDATED events
  useEffect(() => {
    if (!isConnected) return;
    const channel = `session:${sessionId}:state`;
    return subscribe(channel, (event) => {
      if (event.type === "PLAYER_UPDATED") fetchPlayers();
    });
  }, [sessionId, isConnected, subscribe, fetchPlayers]);

  const handleToggle = useCallback(
    async (playerId: string, currentType: "human" | "ai") => {
      if (togglingId) return;
      setTogglingId(playerId);
      const newType = currentType === "ai" ? "human" : "ai";
      try {
        await fetch(`/api/sessions/${sessionId}/switch-control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, controlType: newType }),
        });
        await fetchPlayers();
      } catch {
        // silent
      } finally {
        setTogglingId(null);
      }
    },
    [sessionId, togglingId, fetchPlayers]
  );

  const handleInvite = useCallback(
    async (playerId: string) => {
      if (!joinCode) return;
      const url = `${window.location.origin}/join?code=${joinCode}&playerId=${playerId}`;
      try {
        await navigator.clipboard.writeText(url);
        setCopiedId(playerId);
        setTimeout(() => setCopiedId((prev) => (prev === playerId ? null : prev)), 2000);
      } catch {
        // Clipboard failed (e.g. non-https) — fallback to prompt
        window.prompt("Copy this invite link:", url);
      }
    },
    [joinCode]
  );

  const pcPlayers = players.filter((p) => p.role !== "gm");

  return (
    <div className={cn("space-y-2", className)}>
      {loading && (
        <span
          className="font-pixel text-[9px] block text-center py-2"
          style={{ color: "var(--foreground-muted)" }}
        >
          Loading...
        </span>
      )}

      {!loading && pcPlayers.length === 0 && (
        <span
          className="font-pixel text-[9px] block text-center py-2"
          style={{ color: "var(--foreground-muted)" }}
        >
          No party members
        </span>
      )}

      {pcPlayers.map((player) => (
        <div key={player.id} className="flex items-center gap-2 px-1 py-1">
          <span
            className="font-pixel text-[9px] uppercase tracking-wider flex-1 truncate"
            style={{ color: "var(--foreground)" }}
          >
            {player.name}
          </span>

          {/* Invite button — only for AI-controlled players when join code is available */}
          {player.controlType === "ai" && joinCode && (
            <button
              type="button"
              onClick={() => handleInvite(player.id)}
              className={cn(
                "flex-shrink-0 px-1.5 py-0.5 border",
                "font-pixel text-[8px] uppercase tracking-wider",
                "transition-none",
                copiedId === player.id
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-[var(--foreground-muted)]/40 text-[var(--foreground-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              )}
              aria-label={`Copy invite link for ${player.name}`}
            >
              {copiedId === player.id ? "Copied!" : "Invite"}
            </button>
          )}

          {/* Human-controlled label */}
          {player.controlType === "human" && (
            <span
              className="font-pixel text-[8px] flex-shrink-0 truncate max-w-[56px]"
              style={{ color: "var(--accent)" }}
              title="Human player"
            >
              Human
            </span>
          )}

          {/* AI/Player toggle switch */}
          <button
            type="button"
            onClick={() => handleToggle(player.id, player.controlType)}
            disabled={togglingId === player.id}
            className={cn(
              "relative flex-shrink-0 w-10 h-5 border-2 transition-none",
              player.controlType === "human"
                ? "bg-[var(--accent)] border-[var(--accent)]"
                : "bg-[var(--surface-elevated)] border-[var(--foreground-muted)]/30",
              togglingId === player.id && "opacity-50"
            )}
            role="switch"
            aria-checked={player.controlType === "human"}
            aria-label={`${player.name}: switch to ${player.controlType === "ai" ? "player" : "AI"} control`}
          >
            <span
              className={cn(
                "absolute top-0.5 w-3.5 h-3.5 transition-none",
                player.controlType === "human"
                  ? "left-[calc(100%-1rem)] bg-[var(--accent-foreground,var(--primary))]"
                  : "left-0.5 bg-[var(--foreground-muted)]"
              )}
            />
          </button>

          <span
            className="font-pixel text-[8px] w-8 text-center flex-shrink-0"
            style={{
              color: player.controlType === "human" ? "var(--accent)" : "var(--foreground-muted)",
            }}
          >
            {player.controlType === "human" ? "PLR" : "AI"}
          </span>
        </div>
      ))}
    </div>
  );
}
