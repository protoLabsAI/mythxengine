"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useEventListener } from "@/contexts/EventBusContext";
import { cn } from "@/lib/utils";
import { typo, pixelSurface } from "@/lib/styles";

// ============================================================================
// Types
// ============================================================================

interface ChorusMessage {
  id: string;
  characterName: string;
  message: string;
  timestamp: number;
}

interface ChorusMessagePayload {
  playerId: string;
  characterName: string;
  message: string;
}

export interface ChorusChannelProps {
  sessionId: string;
  /** The character name of the current player (for attribution) */
  characterName: string;
  /** The player ID of the current player */
  playerId: string;
  /** Additional CSS classes for the outer container */
  className?: string;
}

// ============================================================================
// ChorusChannel
// ============================================================================

/**
 * ChorusChannel — a compact, collapsible real-time side chat for multiplayer sessions.
 *
 * Non-spotlight players use this to react and communicate without interrupting
 * the main narrative. Messages are ephemeral (no persistence — real-time only).
 */
export function ChorusChannel({
  sessionId,
  characterName,
  playerId,
  className,
}: ChorusChannelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChorusMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll when new messages arrive and panel is open
  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  // Clear unread count when opening
  useEffect(() => {
    if (isOpen) {
      setUnread(0);
    }
  }, [isOpen]);

  // Subscribe to chorus events
  const handleChorusEvent = useCallback(
    (event: { type: string; payload: unknown }) => {
      if (event.type !== "CHORUS_MESSAGE") return;
      const payload = event.payload as ChorusMessagePayload;
      const msg: ChorusMessage = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        characterName: payload.characterName,
        message: payload.message,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev.slice(-49), msg]); // Keep last 50
      if (!isOpen) {
        setUnread((n) => n + 1);
      }
    },
    [isOpen]
  );

  useEventListener(`session:${sessionId}:chorus`, handleChorusEvent);

  const handleSend = useCallback(async () => {
    const text = draft.trim();
    if (!text || isSending) return;

    setIsSending(true);

    try {
      const res = await fetch(`/api/sessions/${sessionId}/chorus`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, characterName, message: text }),
      });
      if (res.ok) {
        // Only clear draft on success so the user can retry on failure
        setDraft("");
      }
    } catch {
      // Non-fatal — keep draft so the user can retry
    } finally {
      setIsSending(false);
    }
  }, [draft, isSending, sessionId, playerId, characterName]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void handleSend();
      }
    },
    [handleSend]
  );

  return (
    <div className={cn("flex flex-col", className)}>
      {/* ── Toggle header ── */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className={cn(
          pixelSurface,
          "flex items-center justify-between px-3 py-1.5 w-full",
          "border-t border-[var(--foreground-muted)]/20",
          "hover:border-[var(--primary)]/40 transition-colors cursor-pointer"
        )}
        style={{ background: "var(--surface-alt, var(--surface))" }}
      >
        <span className={cn(typo.label, "text-[var(--foreground-muted)]")}>
          CHORUS {isOpen ? "▲" : "▼"}
        </span>
        {!isOpen && unread > 0 && (
          <span
            className={cn(
              typo.label,
              "px-1.5 py-0.5 text-[var(--background)]",
              "bg-[var(--primary)] min-w-[1.25rem] text-center"
            )}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {/* ── Collapsible body ── */}
      {isOpen && (
        <div
          className="flex flex-col border-t border-[var(--foreground-muted)]/20"
          style={{ background: "var(--surface)" }}
        >
          {/* Message list */}
          <div
            ref={scrollRef}
            className="overflow-y-auto flex flex-col gap-0.5 px-2 py-1.5"
            style={{ maxHeight: "140px" }}
          >
            {messages.length === 0 ? (
              <span
                className={cn(typo.label, "text-[var(--foreground-muted)]/50 py-2 text-center")}
              >
                No reactions yet
              </span>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className="flex items-start gap-1.5">
                  <span
                    className={cn(typo.label, "text-[var(--primary)] shrink-0 leading-tight")}
                    style={{ fontSize: "9px" }}
                  >
                    {msg.characterName}:
                  </span>
                  <span
                    className={cn(typo.label, "text-[var(--foreground-muted)] leading-tight")}
                    style={{ fontSize: "9px" }}
                  >
                    {msg.message}
                  </span>
                </div>
              ))
            )}
          </div>

          {/* Input */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 border-t border-[var(--foreground-muted)]/20">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isSending}
              placeholder="React..."
              maxLength={200}
              className={cn(
                typo.label,
                "flex-1 bg-transparent border border-[var(--foreground-muted)]/20 px-2 py-1",
                "text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]/40",
                "focus:outline-none focus:border-[var(--primary)]/50",
                "disabled:opacity-50"
              )}
              style={{ fontSize: "9px" }}
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!draft.trim() || isSending}
              className={cn(
                typo.label,
                "px-2 py-1 border border-[var(--foreground-muted)]/20",
                "text-[var(--foreground-muted)] hover:text-[var(--primary)]",
                "hover:border-[var(--primary)]/50 transition-colors",
                "disabled:opacity-30 disabled:cursor-not-allowed"
              )}
              style={{ fontSize: "9px" }}
            >
              SEND
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
