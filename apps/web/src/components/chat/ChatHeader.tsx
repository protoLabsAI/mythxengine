"use client";

import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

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
}

// ---- Main Component --------------------------------------------------------

/**
 * ChatHeader - Top bar for the chat page
 *
 * Displays the MythxEngine branding, current session title,
 * and action buttons (new chat, toggle sidebar).
 * Styled in the GlyphKit 16-bit aesthetic.
 */
export function ChatHeader({
  sessionTitle,
  isStreaming = false,
  sidebarOpen = true,
  onToggleSidebar,
  onNewChat,
  className,
}: ChatHeaderProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between px-4 py-2",
        "border-b-4 border-[var(--accent)]",
        "shadow-pixel-raised",
        "flex-shrink-0",
        className
      )}
      style={{ background: "var(--primary)" }}
    >
      {/* Left: Home + Branding */}
      <div className="flex items-center gap-3">
        <Link
          href="/"
          className="font-pixel text-[10px] text-[var(--primary-foreground)]/60 hover:text-[var(--primary-foreground)] transition-none"
          title="Back to menu"
        >
          &larr;
        </Link>
        <h1
          className="font-pixel text-[10px] uppercase tracking-wider"
          style={{ color: "var(--primary-foreground)" }}
        >
          Mythx Chat
        </h1>
      </div>

      {/* Center: Session title + streaming indicator */}
      <div className="flex-1 flex items-center justify-center gap-2 min-w-0 px-4">
        {sessionTitle && (
          <span
            className="text-xs truncate max-w-[240px]"
            style={{ color: "var(--primary-foreground)" }}
            title={sessionTitle}
          >
            {sessionTitle}
          </span>
        )}
        {isStreaming && (
          <span
            className="font-pixel text-[8px] uppercase animate-pixel-pulse flex-shrink-0"
            style={{ color: "var(--primary-foreground)" }}
          >
            Thinking...
          </span>
        )}
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        {onNewChat && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onNewChat}
            title="New chat"
            className="text-[var(--primary-foreground)] hover:bg-[var(--primary-foreground)]/10"
          >
            <span className="font-pixel text-[10px]">+</span>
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
            <span className="font-pixel text-[10px]">{sidebarOpen ? "\u00AB" : "\u00BB"}</span>
          </Button>
        )}
      </div>
    </div>
  );
}

export default ChatHeader;
