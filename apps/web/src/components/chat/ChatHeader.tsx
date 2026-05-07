"use client";

import React, { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { Button } from "@/components/ui/button";
import { PresenceIndicatorWithLabel } from "@/components/multiplayer/PresenceIndicator";
import { usePlayerPresence } from "@/hooks/use-player-presence";
import { PCControlPanel } from "@/components/multiplayer/PCControlPanel";

// ---- Types ----------------------------------------------------------------

export interface ChatHeaderProps {
  /** Current session title to display */
  sessionTitle?: string;
  /** Whether the AI is currently streaming */
  isStreaming?: boolean;
  /** Whether the sidebar is visible */
  sidebarOpen?: boolean;
  /** Toggle sidebar visibility */
  onToggleSidebar?: () => void;
  /** Create a new chat session */
  onNewChat?: () => void;
  /** Additional CSS classes */
  className?: string;
  /**
   * Session ID used to subscribe to presence events.
   * When provided, connected players are shown in the header.
   * Must be rendered inside an EventBusProvider.
   */
  sessionId?: string;
  /**
   * Whether the current user is the GM.
   * When true and sessionId is set, a party control button is shown.
   */
  isGM?: boolean;
}

// ---- Internal: Presence strip ----------------------------------------------

/**
 * ChatHeaderPresence — renders connected-player indicators.
 *
 * Isolated into its own component so that usePlayerPresence (which calls
 * useEventBusContext internally) is only invoked when a sessionId is available,
 * keeping ChatHeader usable outside an EventBusProvider.
 *
 * Hidden when ≤1 player is tracked (single-player sessions).
 */
function ChatHeaderPresence({ sessionId }: { sessionId: string }) {
  const players = usePlayerPresence(sessionId);

  // Hidden in single-player sessions
  if (players.length <= 1) return null;

  return (
    <div
      className="flex items-center gap-3 flex-wrap"
      aria-label="Connected players"
      data-testid="presence-indicators"
    >
      {players.map((player) => (
        <PresenceIndicatorWithLabel
          key={player.playerId}
          status={player.status}
          playerName={player.playerName}
        />
      ))}
    </div>
  );
}

// ---- Main Component --------------------------------------------------------

/**
 * ChatHeader - Top bar for the chat page
 *
 * Displays the MythxEngine branding, current session title,
 * and action buttons (new chat, toggle sidebar).
 * When sessionId is provided, shows presence indicators for connected players.
 * Styled in the GlyphKit 16-bit aesthetic.
 */
export function ChatHeader({
  sessionTitle,
  isStreaming = false,
  sidebarOpen = true,
  onToggleSidebar,
  onNewChat,
  className,
  sessionId,
  isGM = false,
}: ChatHeaderProps) {
  const [showPCPanel, setShowPCPanel] = useState(false);

  return (
    <div className={cn("relative flex-shrink-0", className)}>
      <div
        className={cn(
          "flex items-center justify-between px-4 py-2",
          "border-b-4 border-[var(--accent)]",
          "shadow-pixel-raised"
        )}
        style={{ background: "var(--primary)" }}
      >
        {/* Left: Home + Branding */}
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className={cn(
              typo.bodyPixel,
              "text-[var(--primary-foreground)]/60 hover:text-[var(--primary-foreground)] transition-none"
            )}
            title="Back to menu"
          >
            &larr;
          </Link>
          <h1
            className={cn(typo.heading, "tracking-wider")}
            style={{ color: "var(--primary-foreground)" }}
          >
            Mythx Chat
          </h1>
        </div>

        {/* Center: Session title + streaming indicator + presence */}
        <div className="flex-1 flex items-center justify-center gap-2 min-w-0 px-4">
          {sessionTitle && (
            <span
              className="text-[length:var(--typo-label)] truncate max-w-[240px]"
              style={{ color: "var(--primary-foreground)" }}
              title={sessionTitle}
            >
              {sessionTitle}
            </span>
          )}
          {isStreaming && (
            <span
              className={cn(typo.label, "animate-pixel-pulse flex-shrink-0")}
              style={{ color: "var(--primary-foreground)" }}
            >
              Thinking...
            </span>
          )}
          {sessionId && <ChatHeaderPresence sessionId={sessionId} />}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          {/* GM party control button — only in multiplayer sessions */}
          {isGM && sessionId && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowPCPanel((v: boolean) => !v)}
              title="Party control"
              aria-label="Open party control panel"
              aria-expanded={showPCPanel}
              className="text-[var(--primary-foreground)] hover:bg-[var(--primary-foreground)]/10"
            >
              <span className={typo.bodyPixel}>⚔</span>
            </Button>
          )}
          {onNewChat && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onNewChat}
              title="New chat"
              className="text-[var(--primary-foreground)] hover:bg-[var(--primary-foreground)]/10"
            >
              <span className={typo.bodyPixel}>+</span>
            </Button>
          )}
          {onToggleSidebar && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleSidebar}
              title={sidebarOpen ? "Hide sessions" : "Show sessions"}
              className="text-[var(--primary-foreground)] hover:bg-[var(--primary-foreground)]/10"
            >
              <span className={typo.bodyPixel}>{sidebarOpen ? "\u00AB" : "\u00BB"}</span>
            </Button>
          )}
        </div>
      </div>

      {/* PC Control Panel — drops down below header when open */}
      {showPCPanel && sessionId && (
        <div className="absolute top-full right-0 z-50 mt-1 mr-2">
          <PCControlPanel sessionId={sessionId} onClose={() => setShowPCPanel(false)} />
        </div>
      )}
    </div>
  );
}

export default ChatHeader;
