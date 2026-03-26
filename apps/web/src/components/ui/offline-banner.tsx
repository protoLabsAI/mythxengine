"use client";

import { type JSX, useEffect } from "react";

/**
 * Props for the OfflineBanner component.
 */
export interface OfflineBannerProps {
  isOffline: boolean;
  onDismiss?: () => void;
}

/**
 * Fixed-position dismissible banner displayed when the user is offline.
 * Returns null when isOffline is false (zero DOM allocation).
 * Visibility driven exclusively by the isOffline prop, not WebSocket state.
 */
export function OfflineBanner({ isOffline, onDismiss }: OfflineBannerProps): JSX.Element | null {
  useEffect(() => {
    if (!onDismiss) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onDismiss();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onDismiss]);

  if (!isOffline) {
    return null;
  }

  return (
    <div
      className="fixed top-0 left-0 right-0 z-40 bg-[var(--warning)] text-[var(--background)] border-b-2 border-[var(--accent)] min-h-12 px-4 py-3 flex items-center justify-between font-pixel"
      role="alert"
      aria-live="assertive"
    >
      <p className="text-[var(--background)] font-pixel text-[length:var(--typo-body)]">
        No internet connection. Some features may not work properly.
      </p>
      {onDismiss !== undefined && (
        <button
          type="button"
          aria-label="Dismiss offline notification"
          className="hover:bg-[var(--accent)] focus:outline-2 focus:outline-[var(--foreground)] active:bg-[var(--secondary)] px-3 py-2 ml-4 font-pixel text-[length:var(--typo-body)] border border-[var(--background)]"
          onClick={onDismiss}
        >
          Dismiss
        </button>
      )}
    </div>
  );
}
