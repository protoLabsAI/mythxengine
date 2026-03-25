"use client";

import { useState, useEffect, useCallback } from "react";
import { Icon } from "@rpg-mcp/mythx-theme";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { useEventBusContext } from "@/contexts/EventBusContext";

// ---- Types ------------------------------------------------------------------

interface PCEntry {
  id: string;
  name: string;
  role: string;
  controlType: "human" | "ai";
  status: string;
  characterId: string | null;
}

export interface PCControlPanelProps {
  /** Session ID */
  sessionId: string;
  /** Called when the panel should close */
  onClose: () => void;
  /** Additional CSS classes */
  className?: string;
}

// ---- Main Component ---------------------------------------------------------

/**
 * PCControlPanel — GM-facing panel to switch AI PCs to player-controlled.
 *
 * Lists all non-GM players in the session with their current controlType.
 * For AI players: shows a "Switch to Player" button.
 * After switching: shows the session join code prominently so the GM can
 * share it with the incoming player.
 *
 * Must be rendered inside an EventBusProvider.
 */
export function PCControlPanel({ sessionId, onClose, className }: PCControlPanelProps) {
  const [players, setPlayers] = useState<PCEntry[]>([]);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [recentlySwitchedId, setRecentlySwitchedId] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { subscribe, isConnected } = useEventBusContext();

  // ---- Fetch players -------------------------------------------------------

  const fetchPlayers = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/switch-control`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { players: PCEntry[]; joinCode: string | null };
      setPlayers(data.players);
      setJoinCode(data.joinCode);
      setError(null);
    } catch (err) {
      console.error("[PCControlPanel] fetchPlayers error:", err);
      setError(err instanceof Error ? err.message : "Failed to load players");
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Initial load
  useEffect(() => {
    fetchPlayers();
  }, [fetchPlayers]);

  // Refresh when a PLAYER_UPDATED event arrives on the state channel
  useEffect(() => {
    if (!isConnected) return;

    const channel = `session:${sessionId}:state`;
    const unsubscribe = subscribe(channel, (event) => {
      if (event.type === "PLAYER_UPDATED") {
        fetchPlayers();
      }
    });

    return unsubscribe;
  }, [sessionId, isConnected, subscribe, fetchPlayers]);

  // ---- Actions -------------------------------------------------------------

  const handleSwitchToPlayer = useCallback(
    async (playerId: string) => {
      if (switchingId) return;
      setSwitchingId(playerId);

      try {
        const res = await fetch(`/api/sessions/${sessionId}/switch-control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, controlType: "human" }),
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
        }

        setRecentlySwitchedId(playerId);
        // Refresh to pick up the updated controlType
        await fetchPlayers();
      } catch (err) {
        console.error("[PCControlPanel] handleSwitchToPlayer error:", err);
        setError(err instanceof Error ? err.message : "Switch failed");
      } finally {
        setSwitchingId(null);
      }
    },
    [sessionId, switchingId, fetchPlayers]
  );

  const handleCopyCode = useCallback(async () => {
    if (!joinCode) return;
    try {
      await navigator.clipboard.writeText(joinCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      // Clipboard unavailable — silently ignore
    }
  }, [joinCode]);

  // ---- Derived state -------------------------------------------------------

  const pcPlayers = players.filter((p) => p.role !== "gm");
  const switchedPlayer = recentlySwitchedId
    ? players.find((p) => p.id === recentlySwitchedId)
    : null;

  // ---- Render --------------------------------------------------------------

  return (
    <div
      className={cn(
        "w-full max-w-sm",
        pixelSurface,
        "bg-[var(--surface)] shadow-pixel-raised",
        className
      )}
      role="dialog"
      aria-label="PC Control Panel"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--foreground-muted)]/20">
        <div className="flex items-center gap-2">
          <Icon name="ui-users" size="xs" className="text-[var(--primary)]" aria-hidden />
          <span className="font-pixel text-xs text-[var(--foreground)] uppercase tracking-wider">
            Party Control
          </span>
        </div>
        <PixelMotion
          as="button"
          type="button"
          steps={4}
          duration="fast"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={onClose}
          className="font-pixel text-[10px] text-[var(--foreground-muted)] hover:text-[var(--foreground)] px-1"
          aria-label="Close panel"
        >
          ✕
        </PixelMotion>
      </div>

      <div className="px-4 py-4 space-y-4">
        {/* Error */}
        {error && (
          <p className="font-pixel text-[10px] text-[var(--destructive)]">{error}</p>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center gap-2 text-[10px] font-pixel text-[var(--foreground-muted)]">
            <Icon name="ui-refresh" size="xs" animation="spin" aria-hidden />
            Loading players...
          </div>
        )}

        {/* Player list */}
        {!loading && pcPlayers.length === 0 && (
          <p className="font-pixel text-[10px] text-[var(--foreground-muted)]">
            No player characters in this session yet.
          </p>
        )}

        {!loading && pcPlayers.length > 0 && (
          <ul className="space-y-2" aria-label="Player characters">
            {pcPlayers.map((player) => (
              <PCRow
                key={player.id}
                player={player}
                isSwitching={switchingId === player.id}
                onSwitchToPlayer={
                  player.controlType === "ai"
                    ? () => handleSwitchToPlayer(player.id)
                    : undefined
                }
              />
            ))}
          </ul>
        )}

        {/* Post-switch: join code + waiting message */}
        {switchedPlayer && joinCode && (
          <div className={cn(pixelSurface, "p-4 space-y-3 bg-[var(--surface-elevated)]")}>
            <p className="text-[10px] font-pixel text-[var(--foreground-muted)] uppercase tracking-wider">
              Join Code
            </p>

            {/* Large join code + copy button */}
            <div className="flex items-center gap-3">
              <span
                className="font-pixel text-2xl tracking-[0.3em] text-[var(--primary)]"
                data-testid="join-code"
              >
                {joinCode}
              </span>
              <PixelMotion
                as="button"
                type="button"
                steps={4}
                duration="fast"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={handleCopyCode}
                className={cn(
                  "ml-auto px-3 py-1.5",
                  "font-pixel text-[10px]",
                  "inline-flex items-center gap-1.5",
                  pixelSurface,
                  codeCopied
                    ? "text-[var(--success)] border-[var(--success)]/30"
                    : "text-[var(--foreground-muted)]"
                )}
                aria-label="Copy join code to clipboard"
              >
                <Icon name={codeCopied ? "ui-check" : "ui-copy"} size="xs" aria-hidden />
                {codeCopied ? "Copied!" : "Copy"}
              </PixelMotion>
            </div>

            {/* Waiting message */}
            <p className="font-pixel text-[10px] text-[var(--foreground-muted)] animate-pixel-pulse">
              Waiting for player to join as {switchedPlayer.name}...
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Sub-component: PCRow --------------------------------------------------

interface PCRowProps {
  player: PCEntry;
  isSwitching: boolean;
  onSwitchToPlayer?: () => void;
}

function PCRow({ player, isSwitching, onSwitchToPlayer }: PCRowProps) {
  const isHuman = player.controlType === "human";
  const isWaiting = player.status === "waiting_for_input";

  return (
    <li
      className={cn(
        "flex items-center gap-3 px-3 py-2",
        pixelSurface,
        "bg-[var(--surface-elevated)]"
      )}
    >
      {/* Control-type icon */}
      <Icon
        name={isHuman ? "ui-user" : "ui-star"}
        size="xs"
        className={
          isHuman ? "text-[var(--success)]" : "text-[var(--foreground-muted)]"
        }
        aria-hidden
      />

      {/* Player name */}
      <span className="flex-1 font-pixel text-xs text-[var(--foreground)] truncate">
        {player.name}
      </span>

      {/* Control-type badge */}
      <span
        className={cn(
          "text-[8px] font-pixel px-1.5 py-0.5 border shrink-0",
          isHuman
            ? "text-[var(--success)] border-[var(--success)]/30 bg-[var(--success)]/10"
            : "text-[var(--foreground-muted)] border-[var(--foreground-muted)]/20"
        )}
      >
        {isHuman ? (isWaiting ? "WAITING" : "HUMAN") : "AI"}
      </span>

      {/* Switch button — only for AI-controlled players */}
      {onSwitchToPlayer && (
        <PixelMotion
          as="button"
          type="button"
          steps={4}
          duration="fast"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={onSwitchToPlayer}
          disabled={isSwitching}
          className={cn(
            "px-2 py-1",
            "font-pixel text-[9px]",
            "inline-flex items-center gap-1",
            pixelSurface,
            "text-[var(--primary)] border-[var(--primary)]/30",
            "hover:bg-[var(--primary)]/10",
            isSwitching && "opacity-50 cursor-not-allowed"
          )}
          aria-label={`Switch ${player.name} to player-controlled`}
        >
          {isSwitching ? (
            <Icon name="ui-refresh" size="xs" animation="spin" aria-hidden />
          ) : (
            <Icon name="ui-user" size="xs" aria-hidden />
          )}
          {isSwitching ? "" : "→ Player"}
        </PixelMotion>
      )}
    </li>
  );
}
