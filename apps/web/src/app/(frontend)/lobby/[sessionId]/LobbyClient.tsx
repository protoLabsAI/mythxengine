"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter, notFound } from "next/navigation";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { GameViewport, ScreenFrame } from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";
import { EventBusProvider, useEventBusContext } from "@/contexts/EventBusContext";
import { useSessionIdentity } from "@/hooks";
import { JoinerCharacterSelect } from "@/components/multiplayer/JoinerCharacterSelect";
import type { BusEvent } from "@/server/eventBus/types";

// ── Types ────────────────────────────────────────────────────────────────────

interface LobbyPlayer {
  id: string;
  name: string;
  role: string;
  controlType: string;
  characterId?: string;
  characterName?: string;
  ready?: boolean;
}

interface LobbyState {
  sessionName: string;
  joinCode: string;
  worldPackId?: string;
  players: LobbyPlayer[];
  readyStates: Record<string, boolean>;
}

// ── Lobby Content (inside EventBusProvider) ──────────────────────────────────

function LobbyContent({ sessionId }: { sessionId: string }) {
  const identity = useSessionIdentity(sessionId);
  const router = useRouter();
  const { subscribe } = useEventBusContext();
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasCharacter, setHasCharacter] = useState(false);

  // Fetch lobby state
  const fetchLobby = useCallback(async () => {
    try {
      // Fetch players + join code (requires session cookie)
      const res = await fetch(`/api/sessions/${sessionId}/switch-control`);
      if (!res.ok) {
        console.error(`[Lobby] switch-control failed: ${res.status}`);
        // If 401, the cookie might not match — still show lobby with empty state
      }
      const data = res.ok ? await res.json() : { players: [], joinCode: "" };

      // Fetch session metadata for name, worldPackId, and readyStates
      // The session GET returns { session: { id, name, worldPackId }, gameSnapshot }
      // For readyStates we need the raw session state
      const sessionRes = await fetch(`/api/sessions/${sessionId}`);
      const sessionData = sessionRes.ok ? await sessionRes.json() : {};

      // readyStates are stored in worldState, which the session GET doesn't expose.
      // Fetch raw state from the session manager via switch-control's session data,
      // or just track ready states client-side via WebSocket events.
      // For now, use empty readyStates — the PLAYER_READY events update in real-time.

      setLobby({
        sessionName: sessionData.session?.name ?? "Game Session",
        joinCode: data.joinCode ?? "",
        worldPackId: sessionData.session?.worldPackId ?? sessionData.gameSnapshot?.worldPackId,
        players: data.players ?? [],
        readyStates: {},
      });
    } catch (err) {
      console.error("[Lobby] fetchLobby error:", err);
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    fetchLobby();
  }, [fetchLobby]);

  // Subscribe to real-time lobby events
  useEffect(() => {
    if (!sessionId) return;
    const channel = `session:${sessionId}:state`;
    const unsub = subscribe(channel, (event: BusEvent) => {
      if (event.type === "PLAYER_UPDATED") {
        fetchLobby();
      } else if (event.type === "PLAYER_READY") {
        const payload = event.payload as { playerId: string; ready: boolean };
        setLobby((prev) =>
          prev
            ? {
                ...prev,
                readyStates: { ...prev.readyStates, [payload.playerId]: payload.ready },
              }
            : prev
        );
      } else if (event.type === "SESSION_STARTED") {
        router.push(`/solo/${sessionId}`);
      }
    });
    return unsub;
  }, [sessionId, subscribe, fetchLobby, router]);

  // Check if current player has a character
  useEffect(() => {
    if (identity === "loading" || identity === "unauthenticated" || !lobby) return;
    const me = lobby.players.find((p) => p.id === identity.playerId);
    setHasCharacter(!!me?.characterId);
  }, [identity, lobby]);

  // Redirect unauthenticated — must be in useEffect to avoid
  // "Cannot update Router while rendering" error
  useEffect(() => {
    if (identity === "unauthenticated") {
      console.warn("[Lobby] No session cookie — redirecting to /join");
      router.replace("/join");
    }
  }, [identity, router]);

  if (identity === "unauthenticated" || identity === "loading" || loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
            Loading lobby...
          </span>
        </div>
      </div>
    );
  }

  if (!lobby) {
    return (
      <div className="h-full flex items-center justify-center">
        <span className="text-[var(--destructive)] font-pixel">Failed to load lobby</span>
      </div>
    );
  }

  const isHost = identity.isHost;
  const humanPlayers = lobby.players.filter((p) => p.controlType === "human" && p.role !== "gm");
  const allReady = humanPlayers.every((p) => lobby.readyStates[p.id]);
  const allHaveCharacters = humanPlayers.every((p) => p.characterId);
  const canStart = allReady && allHaveCharacters && humanPlayers.length > 0;
  const myReady = lobby.readyStates[identity.playerId] ?? false;

  const handleReady = async () => {
    await fetch(`/api/sessions/${sessionId}/ready`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ready: !myReady }),
    });
  };

  const handleStart = async () => {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/start`, {
        method: "POST",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Failed to start");
      }
    } catch {
      setError("Network error");
    } finally {
      setStarting(false);
    }
  };

  const handleCharacterCreated = () => {
    setHasCharacter(true);
    fetchLobby();
  };

  // Show character select for joiners who don't have one yet
  if (!isHost && !hasCharacter && lobby.worldPackId) {
    return (
      <JoinerCharacterSelect
        sessionId={sessionId}
        worldPackId={lobby.worldPackId}
        playerId={identity.playerId}
        existingCharacterIds={lobby.players.filter((p) => p.characterId).map((p) => p.characterId!)}
        onComplete={handleCharacterCreated}
      />
    );
  }

  return (
    <div className="h-full flex flex-col gap-4 p-4">
      {/* Header */}
      <PixelWindow title="GAME LOBBY" variant="default" className="flex-shrink-0">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground)]">
              {lobby.sessionName}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-pixel text-[9px] text-[var(--foreground-muted)] uppercase tracking-wider">
              Code:
            </span>
            <span className="font-pixel text-[length:var(--typo-heading)] text-[var(--primary)] tracking-widest">
              {lobby.joinCode}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard
                  .writeText(`${window.location.origin}/join?code=${lobby.joinCode}`)
                  .catch(() => {});
              }}
              className="text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              aria-label="Copy invite link"
            >
              <Icon name="ui-copy" size="sm" />
            </button>
          </div>
        </div>
      </PixelWindow>

      {/* Player List */}
      <PixelWindow title="PLAYERS" variant="simple" className="flex-1 min-h-0">
        <div className="space-y-2">
          {lobby.players
            .filter((p) => {
              // Exclude GM records (shown separately below)
              if (p.role === "gm") return false;
              // Exclude auto-created player records from character API
              // that duplicate the GM (same name, id=characterId)
              if (p.characterId === p.id) {
                const gmNames = lobby.players.filter((g) => g.role === "gm").map((g) => g.name);
                if (gmNames.includes(p.name)) return false;
              }
              return true;
            })
            .map((player) => {
              const isMe = player.id === identity.playerId;
              const ready = lobby.readyStates[player.id] ?? false;
              return (
                <div
                  key={player.id}
                  className={cn(
                    pixelSurface,
                    "p-3 flex items-center justify-between",
                    isMe && "border-[var(--primary)]/40"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-lg">{ready ? "✓" : "⏳"}</span>
                    <div>
                      <span
                        className={cn(
                          "font-pixel text-[length:var(--typo-body)]",
                          isMe ? "text-[var(--primary)]" : "text-[var(--foreground)]"
                        )}
                      >
                        {player.name}
                        {isMe && " (you)"}
                      </span>
                      {player.characterName && (
                        <span className="block font-pixel text-[9px] text-[var(--foreground-muted)]">
                          {player.characterName}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {player.controlType === "ai" && (
                      <span className="font-pixel text-[9px] text-[var(--accent)] uppercase">
                        AI
                      </span>
                    )}
                    {!player.characterId && player.controlType === "human" && (
                      <span className="font-pixel text-[9px] text-[var(--warning)] uppercase">
                        No character
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

          {/* GM row — show only named GM (skip auto-created AI "gm" record) */}
          {lobby.players
            .filter((p) => p.role === "gm" && p.name)
            .slice(0, 1)
            .map((gm) => (
              <div
                key={gm.id}
                className={cn(pixelSurface, "p-3 flex items-center gap-3 opacity-60")}
              >
                <Icon name="ui-crown" size="sm" className="text-[var(--warning)]" />
                <span className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
                  {gm.name} (GM)
                </span>
              </div>
            ))}
        </div>
      </PixelWindow>

      {/* Actions */}
      <PixelWindow variant="simple" className="flex-shrink-0">
        <div className="flex items-center justify-between p-2">
          {error && (
            <span className="font-pixel text-[9px] text-[var(--destructive)]">{error}</span>
          )}
          <div className="flex items-center gap-3 ml-auto">
            {!isHost && (
              <PixelButton
                onClick={handleReady}
                className={cn(
                  "px-4 py-2 font-pixel text-[length:var(--typo-body)]",
                  "border-2 rounded-none inline-flex items-center gap-2",
                  myReady
                    ? "bg-[var(--success)] text-[var(--success-foreground)] border-[var(--success)]"
                    : "bg-[var(--surface)] text-[var(--foreground)] border-[var(--foreground-muted)]/30"
                )}
              >
                {myReady ? "✓ Ready" : "Ready Up"}
              </PixelButton>
            )}
            {isHost && (
              <PixelButton
                onClick={handleStart}
                disabled={!canStart || starting}
                className={cn(
                  "px-6 py-2 font-pixel text-[length:var(--typo-body)]",
                  "border-2 rounded-none inline-flex items-center gap-2",
                  canStart && !starting
                    ? "bg-[var(--success)] text-[var(--success-foreground)] border-[var(--success)]"
                    : "bg-[var(--surface)] text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30 cursor-not-allowed"
                )}
              >
                <Icon name="ui-play" size="xs" aria-hidden />
                {starting ? "Starting..." : "Start Adventure"}
              </PixelButton>
            )}
          </div>
        </div>
      </PixelWindow>
    </div>
  );
}

// ── Page Wrapper ─────────────────────────────────────────────────────────────

export default function LobbyClient() {
  const params = useParams();
  const sessionId = params.sessionId;

  if (typeof sessionId !== "string" || !sessionId.trim()) {
    notFound();
  }

  return (
    <GameViewport maxWidth={800} maxHeight={600} aspectRatio="4:3" frameVariant="simple">
      <ScreenFrame scanlines className="h-full">
        <EventBusProvider sessionId={sessionId}>
          <LobbyContent sessionId={sessionId} />
        </EventBusProvider>
      </ScreenFrame>
    </GameViewport>
  );
}
