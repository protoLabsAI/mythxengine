"use client";

import { useEffect, useCallback } from "react";
import { PixelDialog } from "@rpg-mcp/mythx-theme/motion";
import { useInterrupt } from "@/contexts/InterruptContext";
import { cn } from "@/lib/utils";
import { InterruptRouter } from "./InterruptRouter";

/**
 * Props for InterruptOverlay component
 */
export interface InterruptOverlayProps {
  /** Additional CSS classes */
  className?: string;
}

/**
 * InterruptOverlay - Modal overlay for agent interrupt requests
 *
 * Renders when an interrupt is active and displays the appropriate form.
 * Handles ESC key to cancel and shows timeout countdown.
 *
 * @example
 * ```tsx
 * // Place at root of game layout
 * <InterruptProvider sessionId={sessionId}>
 *   <GameContent />
 *   <InterruptOverlay />
 * </InterruptProvider>
 * ```
 */
export function InterruptOverlay({ className }: InterruptOverlayProps) {
  const { activeInterrupt, resolve, reject, remainingTime, isActive } =
    useInterrupt();

  // Handle ESC key to cancel
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape" && isActive) {
        reject("cancelled by user");
      }
    },
    [isActive, reject]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  if (!isActive || !activeInterrupt) {
    return null;
  }

  // Format remaining time
  const formatTime = (ms: number): string => {
    const seconds = Math.ceil(ms / 1000);
    return `${seconds}s`;
  };

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center",
        "bg-black/60 backdrop-blur-sm",
        className
      )}
    >
      <PixelDialog
        open={isActive}
        onClose={() => reject("dismissed")}
        variant="scale"
        showOverlay={false}
        closeOnOverlayClick={false}
        className="max-w-lg w-full mx-4"
      >
        <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none shadow-2xl">
          {/* Header */}
          <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-yellow-400 animate-pixel-pulse">
                <svg
                  className="w-5 h-5"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                    clipRule="evenodd"
                  />
                </svg>
              </span>
              <span className="text-sm font-pixel font-medium text-[var(--foreground)]">
                Action Required
              </span>
            </div>

            {/* Timeout countdown */}
            {remainingTime !== null && remainingTime > 0 && (
              <div
                className={cn(
                  "text-xs font-pixel px-2 py-1 rounded-none border-2",
                  remainingTime <= 5000
                    ? "bg-red-500/20 text-red-400 border-red-500/30 animate-pixel-pulse"
                    : "bg-[var(--surface-elevated)] text-[var(--foreground-muted)] border-[var(--foreground-muted)]/30"
                )}
              >
                {formatTime(remainingTime)}
              </div>
            )}
          </div>

          {/* Content */}
          <div className="p-4">
            {/* Prompt */}
            <p className="text-[var(--foreground)] mb-4">{activeInterrupt.prompt}</p>

            {/* Form based on interrupt type */}
            <InterruptRouter
              interrupt={activeInterrupt}
              onSubmit={resolve}
              onCancel={() => reject("cancelled")}
            />
          </div>

          {/* Footer hint */}
          <div className="px-4 py-2 bg-[var(--background)]/50 border-t-2 border-[var(--foreground-muted)]/30 text-xs font-pixel text-[var(--foreground-muted)]">
            Press ESC to cancel
          </div>
        </div>
      </PixelDialog>
    </div>
  );
}
