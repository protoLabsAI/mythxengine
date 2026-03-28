"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@rpg-mcp/mythx-theme";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";

export interface JoinSessionProps {
  /** Called after a successful join. Receives sessionId and playerId. */
  onJoined?: (sessionId: string, playerId: string) => void;
  /** Called when the user cancels */
  onCancel?: () => void;
  /** Whether to navigate to the session automatically after joining */
  autoNavigate?: boolean;
  /**
   * Pre-fill the join code field (e.g. when arriving from a shared invite URL).
   */
  initialJoinCode?: string;
  /**
   * When set the joining player takes over an existing AI-controlled PC's
   * character instead of getting a fresh empty player slot.
   */
  targetPlayerId?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * JoinSession — form to join an existing multiplayer session.
 *
 * The player enters a 6-character alphanumeric code and a display name.
 * On success the API returns a sessionId + playerId which are stored in
 * sessionStorage so the session page can identify this player.
 */
export function JoinSession({
  onJoined,
  onCancel,
  autoNavigate = true,
  initialJoinCode,
  targetPlayerId,
  className,
}: JoinSessionProps) {
  const router = useRouter();

  const [joinCode, setJoinCode] = useState(initialJoinCode?.toUpperCase() ?? "");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(undefined);

      const code = joinCode.trim().toUpperCase();
      const name = displayName.trim();

      if (!code) {
        setError("Please enter a session code");
        return;
      }
      if (!/^[A-Z0-9]{4,8}$/.test(code)) {
        setError("Codes are 4-8 alphanumeric characters");
        return;
      }
      if (!name) {
        setError("Please enter your display name");
        return;
      }

      setLoading(true);

      try {
        const res = await fetch("/api/sessions/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            joinCode: code,
            displayName: name,
            ...(targetPlayerId ? { targetPlayerId } : {}),
          }),
        });

        const data = (await res.json()) as {
          sessionId?: string;
          playerId?: string;
          characterId?: string;
          role?: string;
          name?: string;
          error?: string;
        };

        if (!res.ok) {
          setError(data.error ?? "Failed to join session");
          return;
        }

        const { sessionId, playerId } = data;
        if (!sessionId || !playerId) {
          setError("Unexpected response from server");
          return;
        }

        // Persist player identity for the session page
        sessionStorage.setItem(`session:${sessionId}:playerId`, playerId);
        sessionStorage.setItem(`session:${sessionId}:displayName`, name);
        sessionStorage.setItem(`session:${sessionId}:role`, data.role ?? "player");
        if (data.characterId) {
          sessionStorage.setItem(`session:${sessionId}:characterId`, data.characterId);
        }
        sessionStorage.setItem(`session:${sessionId}:isHost`, "false");

        onJoined?.(sessionId, playerId);

        if (autoNavigate) {
          router.push(`/world/default/session/${sessionId}`);
        }
      } catch (err) {
        console.error("[JoinSession] Error:", err);
        setError("Network error — please try again");
      } finally {
        setLoading(false);
      }
    },
    [joinCode, displayName, targetPlayerId, onJoined, autoNavigate, router]
  );

  return (
    <div className={cn("w-full max-w-md", className)}>
      <div className={cn(pixelSurface, "p-6")}>
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Icon name="ui-key" size="md" className="text-[var(--primary)]" aria-hidden />
          <h2 className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground)]">
            Join Session
          </h2>
        </div>

        {/* Character takeover banner */}
        {targetPlayerId && (
          <div
            className="mb-4 px-3 py-2 border border-[var(--accent)]/40 bg-[var(--surface-elevated)]"
            role="note"
          >
            <p className="font-pixel text-[9px] uppercase tracking-wider text-[var(--accent)] mb-0.5">
              Taking over an AI companion
            </p>
            <p className="font-pixel text-[9px] text-[var(--foreground-muted)]">
              You&apos;ll step into an existing character&apos;s role. Their name and stats carry
              over — only control switches to you.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Join code field */}
          <div>
            <label
              htmlFor="join-code"
              className="block text-[10px] font-pixel text-[var(--foreground-muted)] mb-1.5 uppercase tracking-wider"
            >
              Session Code
            </label>
            <input
              id="join-code"
              type="text"
              value={joinCode}
              onChange={(e) => {
                setJoinCode(e.target.value.toUpperCase());
                setError(undefined);
              }}
              placeholder="e.g. AB3X7Y"
              maxLength={8}
              disabled={loading}
              className={cn(
                "w-full px-4 py-3",
                pixelSurface,
                "font-pixel text-[length:var(--typo-heading)] tracking-widest uppercase",
                "text-[var(--foreground)] placeholder-[var(--foreground-muted)]",
                "focus:outline-none focus:border-[var(--primary)]/60",
                "bg-[var(--surface-elevated)]",
                loading && "opacity-50 cursor-not-allowed"
              )}
              aria-label="Session join code"
              autoComplete="off"
            />
          </div>

          {/* Display name field */}
          <div>
            <label
              htmlFor="display-name"
              className="block text-[10px] font-pixel text-[var(--foreground-muted)] mb-1.5 uppercase tracking-wider"
            >
              Your Name
            </label>
            <input
              id="display-name"
              type="text"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setError(undefined);
              }}
              placeholder="Display name"
              maxLength={50}
              disabled={loading}
              className={cn(
                "w-full px-4 py-3",
                pixelSurface,
                "font-pixel text-[length:var(--typo-heading)]",
                "text-[var(--foreground)] placeholder-[var(--foreground-muted)]",
                "focus:outline-none focus:border-[var(--primary)]/60",
                "bg-[var(--surface-elevated)]",
                loading && "opacity-50 cursor-not-allowed"
              )}
              aria-label="Your display name"
              autoComplete="nickname"
            />
          </div>

          {/* Error message */}
          {error && (
            <p className="flex items-center gap-1.5 text-[10px] font-pixel text-[var(--destructive)]">
              <Icon name="ui-warning" size="xs" aria-hidden />
              {error}
            </p>
          )}

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2">
            <PixelMotion
              as="button"
              type="submit"
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              disabled={loading || !joinCode.trim() || !displayName.trim()}
              className={cn(
                "flex-1 px-4 py-3",
                "bg-[var(--primary)] text-[var(--primary-foreground)]",
                "font-pixel text-[length:var(--typo-body)]",
                "inline-flex items-center justify-center gap-2",
                "min-h-[44px]",
                loading || !joinCode.trim() || !displayName.trim()
                  ? "opacity-50 cursor-not-allowed"
                  : "hover:bg-[var(--primary)]/90"
              )}
            >
              {loading ? (
                <>
                  <Icon name="ui-refresh" size="sm" animation="spin" aria-hidden />
                  <span>Joining...</span>
                </>
              ) : (
                <>
                  <span>Join</span>
                  <Icon name="ui-arrow-right" size="xs" aria-hidden />
                </>
              )}
            </PixelMotion>

            {onCancel && (
              <PixelMotion
                as="button"
                type="button"
                steps={4}
                duration="fast"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={onCancel}
                disabled={loading}
                className={cn(
                  "px-4 py-3",
                  pixelSurface,
                  "font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]",
                  "inline-flex items-center justify-center",
                  "min-h-[44px]",
                  loading && "opacity-50 cursor-not-allowed"
                )}
              >
                Cancel
              </PixelMotion>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
