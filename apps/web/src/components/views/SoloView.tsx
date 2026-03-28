"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventListener } from "@/contexts/EventBusContext";
import { HudBar } from "@/components/game/HudBar";
import { PartyPanel } from "@/components/game/PartyPanel";
import { NarrativeChat } from "@/components/game/NarrativeChat";
import { GameLogDrawer } from "@/components/game-log";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";
import { ToolActivityLog } from "@/components/game-events/ToolActivityLog";
import { ChorusChannel } from "@/components/multiplayer/ChorusChannel";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { typo, pixelSurface } from "@/lib/styles";

export interface SoloViewProps {
  sessionId: string;
  characterId: string;
  location?: string;
  className?: string;
  messages: UIMessage[];
  sendMessage?: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  isStreaming: boolean;
  status: ChatStatus;
  stop: () => void;
  addToolOutput: (options: { tool: string; toolCallId: string; output: unknown }) => Promise<void>;
  /** When true, hides the input form (joiner/observer mode) */
  readOnly?: boolean;
}

// ============================================================================
// Join Toast
// ============================================================================

interface JoinToast {
  id: number;
  playerName: string;
}

// ============================================================================
// Join Code Badge
// ============================================================================

interface JoinBadgeProps {
  joinCode: string;
}

function JoinCodeBadge({ joinCode }: JoinBadgeProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    const url = `${window.location.origin}/join?code=${joinCode}`;
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        window.prompt("Copy this invite link:", url);
      });
  }, [joinCode]);

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Click to copy invite link"
      className={cn(
        "flex items-center gap-1 px-2 py-0.5 border border-[var(--foreground-muted)]/30",
        "hover:border-[var(--primary)]/50 transition-colors cursor-pointer"
      )}
      style={{ background: "var(--surface)" }}
    >
      <span className={cn(typo.label, "text-[var(--foreground-muted)]")}>
        {copied ? "COPIED!" : `JOIN: ${joinCode}`}
      </span>
    </button>
  );
}

// ============================================================================
// SoloView
// ============================================================================

/**
 * SoloView - Chat-first RPG game interface
 *
 * HudBar shows only the player's HP/ailments + time + location.
 * Side drawer has two tabs: GAME LOG (events + tool activity) and PARTY.
 */
export function SoloView({
  sessionId,
  characterId,
  location,
  className,
  messages,
  sendMessage,
  isStreaming,
  status,
  stop,
  addToolOutput,
  readOnly,
}: SoloViewProps) {
  const { state, getCharacter } = useGameState();

  // Read playerId from sessionStorage — avoids prop-drilling and ensures
  // the correct player ID is always used even if the parent doesn't pass it
  const [playerId, setPlayerId] = useState<string | null>(null);
  useEffect(() => {
    setPlayerId(sessionStorage.getItem(`session:${sessionId}:playerId`));
  }, [sessionId]);

  const { combat, time } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);
  const partyMembers = state.characters.filter((c) => c.id !== characterId);

  // ── Join code (for host badge) ─────────────────────────────────────────────
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [hasAIPlayers, setHasAIPlayers] = useState(false);
  const [hasMultipleHumanPlayers, setHasMultipleHumanPlayers] = useState(false);

  const refreshSwitchControl = useCallback(() => {
    fetch(`/api/sessions/${sessionId}/switch-control`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setJoinCode(data.joinCode ?? null);
        const players = Array.isArray(data.players) ? data.players : [];
        setHasAIPlayers(players.some((p: { controlType: string }) => p.controlType === "ai"));
        const humanCount = players.filter(
          (p: { controlType: string; role?: string }) =>
            p.controlType === "human" && p.role !== "gm"
        ).length;
        setHasMultipleHumanPlayers(humanCount > 1);
      })
      .catch(() => {
        /* non-fatal */
      });
  }, [sessionId]);

  useEffect(() => {
    refreshSwitchControl();
  }, [refreshSwitchControl]);

  // ── Player join toast ──────────────────────────────────────────────────────
  const [toasts, setToasts] = useState<JoinToast[]>([]);
  const toastIdRef = useRef(0);

  const addToast = useCallback((playerName: string) => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev, { id, playerName }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const handlePlayerUpdated = useCallback(
    (event: { type: string; payload: unknown }) => {
      if (event.type !== "PLAYER_UPDATED") return;
      const payload = event.payload as {
        playerName?: string;
        controlType?: string;
      };
      if (payload.controlType === "human" && payload.playerName) {
        addToast(payload.playerName);
        refreshSwitchControl();
      }
    },
    [addToast, refreshSwitchControl]
  );

  useEventListener(`session:${sessionId}:state`, handlePlayerUpdated);

  return (
    <div
      className={cn("h-full flex flex-col", className)}
      style={{ background: "var(--background)" }}
    >
      {/* ── HUD bar with optional join badge ── */}
      <div className="flex items-center flex-shrink-0">
        <div className="flex-1 min-w-0">
          <HudBar character={myCharacter} time={time} location={location} />
        </div>
        {joinCode && hasAIPlayers && (
          <div className={cn(pixelSurface, "flex-shrink-0 px-2 py-1.5 border-l-0")}>
            <JoinCodeBadge joinCode={joinCode} />
          </div>
        )}
      </div>

      <div className="flex-1 flex overflow-hidden relative">
        {/* ── Player join toasts (absolute overlay, no layout shift) ── */}
        {toasts.length > 0 && (
          <div className="absolute top-2 left-0 right-0 flex flex-col items-center gap-1 z-50 pointer-events-none">
            {toasts.map((toast) => (
              <PixelMotion
                key={toast.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                steps={4}
                duration="fast"
              >
                <div
                  className={cn(
                    pixelSurface,
                    "px-4 py-2 border-[var(--primary)] flex items-center gap-2"
                  )}
                >
                  <span className={cn(typo.bodyPixel, "text-[var(--primary)]")}>
                    {toast.playerName} joined the session
                  </span>
                </div>
              </PixelMotion>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-hidden min-w-0 flex flex-col">
          <NarrativeChat
            messages={messages}
            sendMessage={sendMessage}
            isStreaming={isStreaming}
            status={status}
            stop={stop}
            addToolOutput={addToolOutput}
            isMyTurn={isMyTurn}
            className="flex-1 min-h-0"
            sessionId={sessionId}
            readOnly={readOnly}
          />
          {/* Chorus channel — visible in multiplayer sessions */}
          {hasMultipleHumanPlayers && playerId && myCharacter && (
            <ChorusChannel
              sessionId={sessionId}
              characterName={myCharacter.name}
              playerId={playerId}
            />
          )}
        </div>

        <GameLogDrawer
          defaultOpen={false}
          partyContent={<PartyPanel partyMembers={partyMembers} sessionId={sessionId} />}
        >
          <GameEventFeed sessionId={sessionId} />
          <ToolActivityLog messages={messages} />
        </GameLogDrawer>
      </div>
    </div>
  );
}
