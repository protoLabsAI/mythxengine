"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useRouter, notFound } from "next/navigation";
import { Button, Icon, Spinner } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { GameViewport, ScreenFrame } from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";
import { EventBusProvider, useEventBusContext } from "@/contexts/EventBusContext";
import { useSessionIdentity } from "@/hooks";
import { CharacterSelect } from "@/components/multiplayer/CharacterSelect";
import { AddAICompanion } from "@/components/multiplayer/AddAICompanion";
import type { BusEvent } from "@/server/eventBus/types";
import { sessionPlayHref } from "@/lib/flags";

// ── Types ────────────────────────────────────────────────────────────────────

interface LobbyPlayer {
  id: string;
  name: string;
  role: string;
  controlType: "human" | "ai";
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

/** `GET /api/sessions/:id/switch-control` body the lobby reads. */
interface SwitchControlResponse {
  players?: LobbyPlayer[];
  joinCode?: string;
}

/** `GET /api/sessions/:id` body the lobby reads. */
interface SessionMetaResponse {
  session?: { name?: string; worldPackId?: string };
  gameSnapshot?: { worldPackId?: string };
}

/** Read `{ error: string }` from a failed response, falling back when absent. */
async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const data: unknown = await res.json().catch(() => null);
  if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
    return data.error || fallback;
  }
  return fallback;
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
  const [addingAI, setAddingAI] = useState(false);

  // The in-flight fetchLobby call. A newer call (e.g. another PLAYER_UPDATED)
  // or unmount aborts it, and only the latest call may write state, so a
  // slower earlier response can't overwrite a newer player list (#1120).
  const lobbyRequestRef = useRef<AbortController | null>(null);

  // Fetch lobby state
  const fetchLobby = useCallback(async () => {
    lobbyRequestRef.current?.abort();
    const controller = new AbortController();
    lobbyRequestRef.current = controller;
    const { signal } = controller;

    // Fetch players + join code (requires session cookie)
    let data: SwitchControlResponse;
    try {
      const res = await fetch(`/api/sessions/${sessionId}/switch-control`, { signal });
      if (!res.ok) {
        console.error(`[Lobby] switch-control failed: ${res.status}`);
        // If 401, the cookie might not match — still show lobby with empty state
      }
      data = res.ok ? ((await res.json()) as SwitchControlResponse) : { players: [], joinCode: "" };
    } catch (err) {
      if (signal.aborted) return;
      console.error("[Lobby] fetchLobby error:", err);
      setLoading(false);
      return;
    }
    if (signal.aborted) return;

    // Fetch session metadata for name and worldPackId. The session GET returns
    // { session: { id, name, worldPackId }, gameSnapshot }. Its own error
    // handling: a failed metadata read still applies the players + join code
    // above, keeping the previous name / world pack (#1120).
    let sessionData: SessionMetaResponse | null = null;
    try {
      const sessionRes = await fetch(`/api/sessions/${sessionId}`, { signal });
      if (sessionRes.ok) {
        sessionData = (await sessionRes.json()) as SessionMetaResponse;
      } else {
        console.error(`[Lobby] session metadata failed: ${sessionRes.status}`);
      }
    } catch (err) {
      if (signal.aborted) return;
      console.error("[Lobby] session metadata error:", err);
    }
    if (signal.aborted) return;

    // readyStates are stored in worldState, which neither route exposes,
    // so they are tracked client-side from PLAYER_READY events. A refetch
    // (e.g. on PLAYER_UPDATED) keeps them, dropping only entries for players
    // no longer in the list (#1028).
    const players: LobbyPlayer[] = data.players ?? [];
    const playerIds = new Set(players.map((p) => p.id));

    setLobby((prev) => ({
      sessionName: sessionData
        ? (sessionData.session?.name ?? "Game Session")
        : (prev?.sessionName ?? "Game Session"),
      joinCode: data.joinCode ?? "",
      worldPackId: sessionData
        ? (sessionData.session?.worldPackId ?? sessionData.gameSnapshot?.worldPackId)
        : prev?.worldPackId,
      players,
      readyStates: Object.fromEntries(
        Object.entries(prev?.readyStates ?? {}).filter(([id]) => playerIds.has(id))
      ),
    }));
    setLoading(false);
  }, [sessionId]);

  useEffect(() => {
    fetchLobby();
  }, [fetchLobby]);

  // Abort the in-flight lobby read on unmount (or sessionId change).
  useEffect(() => {
    return () => {
      lobbyRequestRef.current?.abort();
      lobbyRequestRef.current = null;
    };
  }, [sessionId]);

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
        router.push(sessionPlayHref(sessionId));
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
          <Spinner size="lg" />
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
  const allPlayers = lobby.players.filter((p) => p.name);
  const humanPlayers = allPlayers.filter((p) => p.controlType === "human");
  // Host is always ready (they control the start button)
  // AI players are always ready
  const allReady = humanPlayers.every((p) =>
    p.id === identity.playerId && isHost ? true : lobby.readyStates[p.id]
  );
  const allHaveCharacters = allPlayers.every((p) => p.characterId);
  const canStart = allReady && allHaveCharacters && allPlayers.length > 0;
  const myReady = isHost || (lobby.readyStates[identity.playerId] ?? false);

  const handleRemoveAI = async (playerId: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/remove-player`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId }),
      });
      if (!res.ok) {
        setError(await readErrorMessage(res, "Failed to remove companion"));
        return;
      }
    } catch {
      setError("Network error");
      return;
    }
    fetchLobby();
  };

  const handleReady = async () => {
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/ready`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ready: !myReady }),
      });
      if (!res.ok) {
        setError(await readErrorMessage(res, "Failed to update ready state"));
      }
    } catch {
      setError("Network error");
    }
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

  const handleAIAdded = () => {
    setAddingAI(false);
    fetchLobby();
  };

  // Show AI companion picker
  if (addingAI && lobby.worldPackId) {
    const takenArchetypeIds = allPlayers
      .map((p) => {
        // Find character to get archetypeId — it's not on the player object directly
        // For now just use characterId as a proxy; the AddAICompanion component
        // filters at the archetype level from the API response
        return p.characterId;
      })
      .filter(Boolean) as string[];

    return (
      <AddAICompanion
        sessionId={sessionId}
        worldPackId={lobby.worldPackId}
        takenArchetypeIds={takenArchetypeIds}
        onComplete={handleAIAdded}
        onCancel={() => setAddingAI(false)}
      />
    );
  }

  // Show character select for any player who doesn't have one yet
  if (!hasCharacter && lobby.worldPackId) {
    return (
      <CharacterSelect
        sessionId={sessionId}
        worldPackId={lobby.worldPackId}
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

      {/* Player List — all PCs shown equally */}
      <PixelWindow title="PLAYERS" variant="simple" className="flex-1 min-h-0">
        <div className="space-y-2">
          {allPlayers.map((player) => {
            const isMe = player.id === identity.playerId;
            const isHostPlayer = player.id === identity.playerId && identity.isHost;
            const isAI = player.controlType === "ai";
            const ready = isHostPlayer || isAI || (lobby.readyStates[player.id] ?? false);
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
                  <span className="text-[length:var(--typo-title)]">
                    {ready ? "\u2713" : "\u23F3"}
                  </span>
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
                  {isHostPlayer && (
                    <span className="font-pixel text-[9px] text-[var(--warning)] uppercase">
                      Host
                    </span>
                  )}
                  {isAI && (
                    <span className="font-pixel text-[9px] text-[var(--info)] uppercase">AI</span>
                  )}
                  {!player.characterId && !isAI && (
                    <span className="font-pixel text-[9px] text-[var(--warning)] uppercase">
                      No character
                    </span>
                  )}
                  {isAI && isHost && (
                    <button
                      type="button"
                      onClick={() => handleRemoveAI(player.id)}
                      className="font-pixel text-[9px] text-[var(--foreground-muted)] hover:text-[var(--destructive)] uppercase ml-1"
                      aria-label={`Remove ${player.name}`}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add AI Companion button — host only */}
        {isHost && lobby.worldPackId && (
          <button
            type="button"
            onClick={() => setAddingAI(true)}
            className={cn(
              pixelSurface,
              "w-full mt-2 p-3 text-center transition-colors",
              "border-dashed border-[var(--foreground-muted)]/30",
              "hover:border-[var(--primary)]/40 hover:bg-[var(--primary)]/5"
            )}
          >
            <span className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
              + Add AI Companion
            </span>
          </button>
        )}
      </PixelWindow>

      {/* Actions */}
      <PixelWindow variant="simple" className="flex-shrink-0">
        <div className="flex items-center justify-between p-2">
          {error && (
            <span className="font-pixel text-[9px] text-[var(--destructive)]">{error}</span>
          )}
          <div className="flex items-center gap-3 ml-auto">
            {!isHost && (
              <Button
                onClick={handleReady}
                variant={myReady ? "default" : "secondary"}
                pixelFont
                aria-pressed={myReady}
                className={cn(
                  "gap-2",
                  myReady && "bg-[var(--success)] text-[var(--success-foreground)]"
                )}
              >
                {myReady ? "✓ Ready" : "Ready Up"}
              </Button>
            )}
            {isHost && (
              <Button
                onClick={handleStart}
                disabled={!canStart || starting}
                pixelFont
                className="gap-2 bg-[var(--success)] text-[var(--success-foreground)]"
              >
                <Icon name="ui-play" size="xs" aria-hidden />
                {starting ? "Starting..." : "Start Adventure"}
              </Button>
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
