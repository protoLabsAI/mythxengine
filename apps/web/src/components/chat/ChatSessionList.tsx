"use client";

import React from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import type { ChatSession } from "@/stores/chat-store";

// ---- Types ----------------------------------------------------------------

export interface ChatSessionListProps {
  /** All chat sessions, sorted by updatedAt descending */
  sessions: ChatSession[];
  /** Currently active session ID */
  currentSessionId: string | null;
  /** Called when a session is selected */
  onSelectSession: (id: string) => void;
  /** Called when the "New Chat" button is clicked */
  onNewChat: () => void;
  /** Called when a session delete button is clicked */
  onDeleteSession: (id: string) => void;
  /** Additional CSS classes */
  className?: string;
}

// ---- Helpers ---------------------------------------------------------------

/** Format a date string as relative time (e.g. "2m ago", "3h ago", "5d ago") */
function formatRelativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;

  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return "just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

/** Truncate a string to a max length with ellipsis */
function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + "\u2026";
}

// ---- Sub-components --------------------------------------------------------

function SessionItem({
  session,
  isActive,
  onSelect,
  onDelete,
}: {
  session: ChatSession;
  isActive: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <PixelMotion initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}>
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onSelect();
        }}
        className={cn(
          "w-full text-left px-3 py-2 rounded-none border-2 group cursor-pointer",
          "transition-none",
          isActive
            ? "border-[var(--accent)] bg-[var(--surface-elevated)]"
            : "border-transparent hover:border-[var(--foreground-muted)]/30 hover:bg-[var(--surface-elevated)]/50"
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div
              className={cn(
                "text-[length:var(--typo-label)] font-medium truncate",
                isActive ? "text-[var(--accent)]" : "text-[var(--foreground)]"
              )}
            >
              {truncate(session.title, 28)}
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-[10px] text-[var(--foreground-muted)]">
                {formatRelativeTime(session.updatedAt)}
              </span>
              {session.messageCount > 0 && (
                <span className="text-[10px] text-[var(--foreground-muted)]">
                  {session.messageCount} msg{session.messageCount !== 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>

          {/* Delete button -- visible on hover */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className={cn(
              "flex-shrink-0 w-5 h-5 flex items-center justify-center",
              "text-[var(--foreground-muted)] hover:text-[var(--error)]",
              "opacity-0 group-hover:opacity-100 transition-none",
              "font-pixel text-[8px]"
            )}
            title="Delete session"
          >
            X
          </button>
        </div>
      </div>
    </PixelMotion>
  );
}

function EmptyState() {
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="text-center">
        <div
          className="font-pixel text-[10px] uppercase tracking-wider mb-2"
          style={{ color: "var(--foreground-muted)" }}
        >
          No conversations yet
        </div>
        <p className="text-[length:var(--typo-label)]" style={{ color: "var(--foreground-muted)" }}>
          Start a new chat to begin
        </p>
      </div>
    </div>
  );
}

// ---- Main Component --------------------------------------------------------

/**
 * ChatSessionList - Sidebar panel listing all chat sessions
 *
 * GlyphKit styled with PixelWindow aesthetics. Shows session title,
 * relative time, and message count. Active session is highlighted
 * with accent border.
 */
export function ChatSessionList({
  sessions,
  currentSessionId,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  className,
}: ChatSessionListProps) {
  // Sort by updatedAt descending
  const sorted = [...sessions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return (
    <div
      className={cn(
        "flex flex-col h-full rounded-none",
        "border-r-2 border-[var(--primary)]",
        className
      )}
      style={{ background: "var(--surface)" }}
    >
      {/* Header */}
      <div
        className="px-3 py-2 border-b-2 flex items-center justify-between flex-shrink-0"
        style={{
          background: "var(--primary)",
          borderColor: "var(--accent)",
        }}
      >
        <h3
          className="font-pixel text-[10px] uppercase tracking-wider"
          style={{ color: "var(--primary-foreground)" }}
        >
          Sessions
        </h3>
      </div>

      {/* New Chat button */}
      <div className="p-2 flex-shrink-0">
        <Button variant="pixel" size="sm" pixelFont onClick={onNewChat} className="w-full">
          + New Chat
        </Button>
      </div>

      {/* Sessions list */}
      {sorted.length === 0 ? (
        <EmptyState />
      ) : (
        <ScrollArea variant="pixel" className="flex-1 min-h-0">
          <div className="px-2 pb-2 space-y-1">
            {sorted.map((session) => (
              <SessionItem
                key={session.id}
                session={session}
                isActive={session.id === currentSessionId}
                onSelect={() => onSelectSession(session.id)}
                onDelete={() => onDeleteSession(session.id)}
              />
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

export default ChatSessionList;
