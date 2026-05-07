"use client";

import { useState, useCallback } from "react";
import { Icon } from "@mythxengine/mythx-theme";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";

export interface LobbyMember {
  playerId: string;
  displayName: string;
  role: "gm" | "player";
  joinedAt: string;
}

export interface SessionLobbyProps {
  /** Session ID */
  sessionId: string;
  /** Human-readable session name */
  sessionName: string;
  /** 6-character join code to display */
  joinCode: string;
  /** Current player's ID */
  currentPlayerId: string;
  /** Current player's role */
  currentRole: "gm" | "player";
  /** All members currently in the lobby */
  members: LobbyMember[];
  /** Whether to show loading state */
  loading?: boolean;
  /** Called when the current player leaves the session */
  onLeave?: () => void;
  /** Called when the GM starts the session (GM only) */
  onStart?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SessionLobby — waiting room shown to all players before a session begins.
 *
 * The GM sees the join code they can share plus a "Start Session" button.
 * Players see who else has joined and can leave while waiting.
 */
export function SessionLobby({
  sessionId,
  sessionName,
  joinCode,
  currentPlayerId,
  currentRole,
  members,
  loading = false,
  onLeave,
  onStart,
  className,
}: SessionLobbyProps) {
  const [leaving, setLeaving] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  const isGM = currentRole === "gm";

  const handleCopyCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(joinCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      // Clipboard not available — silently ignore
    }
  }, [joinCode]);

  const handleLeave = useCallback(async () => {
    if (leaving) return;
    setLeaving(true);

    try {
      await fetch("/api/sessions/join", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, playerId: currentPlayerId }),
      });

      // Clean up session storage
      sessionStorage.removeItem(`session:${sessionId}:playerId`);
      sessionStorage.removeItem(`session:${sessionId}:displayName`);
      sessionStorage.removeItem(`session:${sessionId}:role`);

      onLeave?.();
    } catch (err) {
      console.error("[SessionLobby] Leave error:", err);
    } finally {
      setLeaving(false);
    }
  }, [sessionId, currentPlayerId, leaving, onLeave]);

  const gmMember = members.find((m) => m.role === "gm");
  const playerMembers = members.filter((m) => m.role === "player");

  return (
    <div className={cn("w-full max-w-lg", className)}>
      <div className={cn(pixelSurface, "p-6 space-y-6")}>
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-pixel text-[length:var(--typo-title)] text-[var(--foreground)]">
              {sessionName}
            </h2>
            <p className="text-[10px] font-pixel text-[var(--foreground-muted)] mt-0.5">
              Session Lobby
            </p>
          </div>

          {/* Role badge */}
          <span
            className={cn(
              "text-[8px] font-pixel px-2 py-0.5 border",
              isGM
                ? "bg-[var(--primary)]/20 text-[var(--primary)] border-[var(--primary)]/30"
                : "bg-[var(--success)]/20 text-[var(--success)] border-[var(--success)]/30"
            )}
          >
            {isGM ? "GM" : "PLAYER"}
          </span>
        </div>

        {/* Join code — visible to all so players can invite others */}
        <div className={cn(pixelSurface, "p-4 bg-[var(--surface-elevated)]")}>
          <p className="text-[10px] font-pixel text-[var(--foreground-muted)] mb-2 uppercase tracking-wider">
            Session Code
          </p>
          <div className="flex items-center gap-3">
            <span className="font-pixel text-[length:var(--typo-title)] tracking-[0.3em] text-[var(--primary)]">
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
              aria-label="Copy session code to clipboard"
            >
              <Icon name={codeCopied ? "ui-check" : "ui-copy"} size="xs" aria-hidden />
              {codeCopied ? "Copied!" : "Copy"}
            </PixelMotion>
          </div>
          <p className="text-[9px] font-pixel text-[var(--foreground-muted)]/70 mt-2">
            Share this code with players to let them join
          </p>
        </div>

        {/* Members list */}
        <div>
          <p className="text-[10px] font-pixel text-[var(--foreground-muted)] mb-3 uppercase tracking-wider flex items-center gap-2">
            <Icon name="ui-users" size="xs" aria-hidden />
            Players ({members.length})
          </p>

          <ul className="space-y-2">
            {/* GM entry */}
            {gmMember && (
              <MemberRow
                member={gmMember}
                isCurrentPlayer={gmMember.playerId === currentPlayerId}
              />
            )}

            {/* Player entries */}
            {playerMembers.length > 0 ? (
              playerMembers.map((member) => (
                <MemberRow
                  key={member.playerId}
                  member={member}
                  isCurrentPlayer={member.playerId === currentPlayerId}
                />
              ))
            ) : (
              <li className="text-[10px] font-pixel text-[var(--foreground-muted)]/60 py-2">
                Waiting for players to join...
              </li>
            )}
          </ul>
        </div>

        {/* Loading indicator */}
        {loading && (
          <div className="flex items-center gap-2 text-[10px] font-pixel text-[var(--foreground-muted)]">
            <Icon name="ui-refresh" size="xs" animation="spin" aria-hidden />
            Refreshing...
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-3 pt-2 border-t border-[var(--foreground-muted)]/20">
          {/* GM: Start Session button */}
          {isGM && onStart && (
            <PixelMotion
              as="button"
              type="button"
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={onStart}
              className={cn(
                "flex-1 px-4 py-3",
                "bg-[var(--primary)] text-[var(--primary-foreground)]",
                "font-pixel text-[length:var(--typo-body)]",
                "inline-flex items-center justify-center gap-2",
                "min-h-[44px]",
                "hover:bg-[var(--primary)]/90"
              )}
            >
              <Icon name="ui-play" size="sm" aria-hidden />
              Start Session
            </PixelMotion>
          )}

          {/* Leave button */}
          <PixelMotion
            as="button"
            type="button"
            steps={4}
            duration="fast"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleLeave}
            disabled={leaving}
            className={cn(
              isGM ? "px-4 py-3" : "flex-1 px-4 py-3",
              pixelSurface,
              "font-pixel text-[length:var(--typo-body)] text-[var(--destructive)]",
              "border-[var(--destructive)]/30",
              "inline-flex items-center justify-center gap-2",
              "min-h-[44px]",
              leaving && "opacity-50 cursor-not-allowed"
            )}
          >
            {leaving ? (
              <Icon name="ui-refresh" size="sm" animation="spin" aria-hidden />
            ) : (
              <>
                <Icon name="ui-arrow-left" size="xs" aria-hidden />
                {isGM ? "Close" : "Leave"}
              </>
            )}
          </PixelMotion>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Internal sub-component
// ---------------------------------------------------------------------------

interface MemberRowProps {
  member: LobbyMember;
  isCurrentPlayer: boolean;
}

function MemberRow({ member, isCurrentPlayer }: MemberRowProps) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 px-3 py-2",
        pixelSurface,
        "bg-[var(--surface-elevated)]",
        isCurrentPlayer && "border-[var(--primary)]/40"
      )}
    >
      {/* Role icon */}
      <Icon
        name={member.role === "gm" ? "ui-star" : "ui-user"}
        size="xs"
        className={
          member.role === "gm" ? "text-[var(--primary)]" : "text-[var(--foreground-muted)]"
        }
        aria-hidden
      />

      {/* Name */}
      <span className="flex-1 font-pixel text-[length:var(--typo-body)] text-[var(--foreground)] truncate">
        {member.displayName}
        {isCurrentPlayer && <span className="ml-2 text-[var(--foreground-muted)]">(you)</span>}
      </span>

      {/* Role badge */}
      <span
        className={cn(
          "text-[8px] font-pixel px-1.5 py-0.5",
          member.role === "gm" ? "text-[var(--primary)]" : "text-[var(--foreground-muted)]"
        )}
      >
        {member.role === "gm" ? "GM" : "Player"}
      </span>
    </li>
  );
}
