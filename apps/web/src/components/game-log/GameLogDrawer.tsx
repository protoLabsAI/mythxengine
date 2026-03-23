"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { SystemEvent } from "@/hooks/use-rpg-agent";

export interface GameLogDrawerProps {
  /** Content to display (typically GameEventFeed) */
  children?: React.ReactNode;
  /** System events from useRpgAgent to display in compact log format */
  systemEvents?: SystemEvent[];
  /** Initial open state */
  defaultOpen?: boolean;
  /** Controlled open state */
  open?: boolean;
  /** Callback when open state changes */
  onOpenChange?: (open: boolean) => void;
  /** Additional CSS classes */
  className?: string;
}

/** Format a timestamp as HH:MM:SS */
function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  const ss = d.getSeconds().toString().padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** Color class per event category */
function categoryColor(category?: SystemEvent["category"]): string {
  switch (category) {
    case "tool":
      return "var(--accent)";
    case "mode":
      return "var(--warning, var(--accent))";
    case "system":
    default:
      return "var(--foreground-muted)";
  }
}

/**
 * GameLogDrawer - Collapsible drawer for game event feed
 *
 * Pixel-styled collapsible drawer that contains the GameEventFeed.
 * Uses step-based animation for the open/close transition.
 *
 * When systemEvents are provided, renders them as a compact timestamped log
 * above any children content.
 *
 * @example
 * ```tsx
 * <GameLogDrawer systemEvents={systemEvents}>
 *   <GameEventFeed sessionId={sessionId} />
 * </GameLogDrawer>
 * ```
 */
export function GameLogDrawer({
  children,
  systemEvents = [],
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className,
}: GameLogDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? internalOpen;
  const eventsScrollRef = useRef<HTMLDivElement>(null);

  const handleToggle = useCallback(() => {
    const newState = !isOpen;
    setInternalOpen(newState);
    onOpenChange?.(newState);
  }, [isOpen, onOpenChange]);

  const handleClose = useCallback(() => {
    setInternalOpen(false);
    onOpenChange?.(false);
  }, [onOpenChange]);

  // Keyboard shortcuts: Escape to close
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleClose]);

  // Auto-scroll system events to bottom on new events
  useEffect(() => {
    if (eventsScrollRef.current) {
      eventsScrollRef.current.scrollTop = eventsScrollRef.current.scrollHeight;
    }
  }, [systemEvents]);

  return (
    <div
      className={cn(
        "flex flex-col",
        "border-l-4 border-[var(--primary)]",
        className
      )}
      style={{
        width: isOpen ? "288px" : "40px",
        transition: "width 0.2s",
        transitionTimingFunction: "steps(4, end)",
      }}
    >
      {/* Toggle button */}
      <PixelMotion
        as="button"
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.05 }}
        onClick={handleToggle}
        className={cn(
          "p-2 font-pixel text-[10px]",
          "flex items-center gap-1",
          "border-b-2 transition-none"
        )}
        style={{
          borderColor: "var(--primary)",
          color: "var(--foreground)",
          background: "var(--surface)",
        }}
        aria-expanded={isOpen}
        aria-label={isOpen ? "Close game log" : "Open game log"}
      >
        <span>{isOpen ? "▸" : "◂"}</span>
        {isOpen && <span>LOG</span>}
      </PixelMotion>

      {/* Content area */}
      {isOpen && (
        <PixelMotion
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          steps={4}
          duration="fast"
          className="flex-1 overflow-hidden flex flex-col"
        >
          <PixelWindow variant="simple" className="h-full flex flex-col">
            {/* System events compact log */}
            {systemEvents.length > 0 && (
              <div
                className="flex-shrink-0 border-b-2"
                style={{
                  borderColor: "var(--primary)",
                  maxHeight: "40%",
                }}
              >
                <div
                  className="px-2 py-1 font-pixel text-[8px] uppercase tracking-wider border-b"
                  style={{
                    color: "var(--foreground-muted)",
                    borderColor: "var(--primary)",
                    background: "var(--surface)",
                  }}
                >
                  System Events
                </div>
                <div
                  ref={eventsScrollRef}
                  className="overflow-y-auto"
                  style={{
                    maxHeight: "120px",
                    background: "var(--surface)",
                  }}
                >
                  {systemEvents.map((event) => (
                    <div
                      key={event.id}
                      className="px-2 py-0.5 flex gap-1 items-start"
                    >
                      <span
                        className="font-pixel text-[8px] shrink-0 opacity-60"
                        style={{ color: "var(--foreground-muted)" }}
                      >
                        {formatTimestamp(event.timestamp)}
                      </span>
                      <span
                        className="font-pixel text-[8px] break-all leading-tight"
                        style={{ color: categoryColor(event.category) }}
                      >
                        {event.text}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Game event feed children */}
            <ScrollArea variant="pixel" className="flex-1 min-h-0">
              {children}
            </ScrollArea>
          </PixelWindow>
        </PixelMotion>
      )}

      {/* Collapsed state indicator */}
      {!isOpen && (
        <div
          className="flex-1 flex items-center justify-center"
          style={{ background: "var(--surface)" }}
        >
          <span
            className="font-pixel text-[10px] rotate-90 whitespace-nowrap"
            style={{ color: "var(--foreground-muted)" }}
          >
            GAME LOG
          </span>
        </div>
      )}
    </div>
  );
}

export default GameLogDrawer;
