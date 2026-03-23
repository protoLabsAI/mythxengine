"use client";

import { useState, useCallback, useEffect } from "react";
import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

export interface GameLogDrawerProps {
  /** Content to display (typically GameEventFeed) */
  children?: React.ReactNode;
  /** Initial open state */
  defaultOpen?: boolean;
  /** Controlled open state */
  open?: boolean;
  /** Callback when open state changes */
  onOpenChange?: (open: boolean) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GameLogDrawer - Collapsible drawer for game event feed
 *
 * Pixel-styled collapsible drawer that contains the GameEventFeed.
 * Uses step-based animation for the open/close transition.
 *
 * @example
 * ```tsx
 * <GameLogDrawer>
 *   <GameEventFeed sessionId={sessionId} />
 * </GameLogDrawer>
 * ```
 */
export function GameLogDrawer({
  children,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className,
}: GameLogDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? internalOpen;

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

  return (
    <div
      className={cn(
        "flex flex-col",
        "border-l-4 border-[var(--primary)]",
        className
      )}
      style={{
        width: isOpen ? "288px" : "40px",
        // GlyphKit pixel-step: steps(4, end) at 200ms — replaces smooth ease transition
        transition: "width 0.2s steps(4, end)",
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
          className="flex-1 overflow-hidden"
        >
          <PixelWindow variant="simple" className="h-full flex flex-col">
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
