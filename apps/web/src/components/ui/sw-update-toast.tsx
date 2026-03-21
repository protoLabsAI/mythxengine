"use client";

import { type JSX, useCallback, useEffect, useRef, useState } from "react";

/**
 * Props for the SWUpdateToast component.
 */
export interface SWUpdateToastProps {
  isOpen: boolean;
  onDismiss: () => void;
  onUpdate: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
}

const COUNTDOWN_INITIAL = 10;

/**
 * Fixed-position toast displayed when a new service worker update is available.
 *
 * Features:
 * - 10-second auto-dismiss countdown (pauses during loading or error states)
 * - Countdown resets on: Update click, Dismiss click, mouse enter/move, focus
 * - Fade-in/fade-out CSS transitions (200ms)
 * - Accessible via role="status" and aria-live="polite"
 */
export function SWUpdateToast({
  isOpen,
  onDismiss,
  onUpdate,
  isLoading,
  error,
}: SWUpdateToastProps): JSX.Element | null {
  const [dismissed, setDismissed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_INITIAL);
  const countdownRef = useRef(countdown);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Keep ref in sync with state for interval callback
  countdownRef.current = countdown;

  // Track open state to reset dismissed when a new update arrives
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      // New update arrived — reset dismissed flag and countdown
      setDismissed(false);
      setCountdown(COUNTDOWN_INITIAL);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  // Fade-in/fade-out logic
  useEffect(() => {
    if (isOpen && !dismissed) {
      // Small delay to allow CSS transition to fire
      const t = setTimeout(() => setVisible(true), 10);
      return () => clearTimeout(t);
    } else {
      setVisible(false);
    }
  }, [isOpen, dismissed]);

  // Countdown timer
  const clearCountdown = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const resetCountdown = useCallback(() => {
    setCountdown(COUNTDOWN_INITIAL);
  }, []);

  useEffect(() => {
    const shouldTick = isOpen && !dismissed && !isLoading && error === null;

    if (shouldTick) {
      intervalRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            // Will be cleaned up by the next render cycle
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      clearCountdown();
    }

    return clearCountdown;
  }, [isOpen, dismissed, isLoading, error, clearCountdown]);

  // Auto-dismiss when countdown hits 0
  useEffect(() => {
    if (countdown === 0 && isOpen && !dismissed && !isLoading && error === null) {
      setDismissed(true);
      onDismiss();
    }
  }, [countdown, isOpen, dismissed, isLoading, error, onDismiss]);

  const handleDismiss = useCallback(() => {
    resetCountdown();
    setDismissed(true);
    onDismiss();
  }, [resetCountdown, onDismiss]);

  const handleUpdate = useCallback(() => {
    resetCountdown();
    onUpdate();
  }, [resetCountdown, onUpdate]);

  const handleMouseEnterOrMove = useCallback(() => {
    resetCountdown();
  }, [resetCountdown]);

  const handleFocus = useCallback(() => {
    resetCountdown();
  }, [resetCountdown]);

  if (!isOpen || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={handleMouseEnterOrMove}
      onMouseMove={handleMouseEnterOrMove}
      onFocus={handleFocus}
      style={{
        position: "fixed",
        bottom: "1.5rem",
        right: "1.5rem",
        zIndex: 9999,
        maxWidth: "22rem",
        width: "100%",
        backgroundColor: "#1e293b",
        color: "#f1f5f9",
        borderRadius: "0.5rem",
        boxShadow: "0 10px 25px rgba(0,0,0,0.4)",
        padding: "1rem 1.25rem",
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(0.5rem)",
        transition: "opacity 200ms ease, transform 200ms ease",
        pointerEvents: "auto",
      }}
    >
      {/* Header */}
      <p style={{ fontWeight: 600, marginBottom: "0.25rem", fontSize: "0.9375rem" }}>
        Update Available
      </p>
      <p style={{ fontSize: "0.875rem", color: "#94a3b8", marginBottom: "0.75rem" }}>
        A new version is ready.
        {!isLoading && error === null && <> Auto-updating in {countdown}s.</>}
      </p>

      {/* Error message */}
      {error !== null && (
        <div
          role="alert"
          style={{
            backgroundColor: "#7f1d1d",
            color: "#fecaca",
            borderRadius: "0.375rem",
            padding: "0.5rem 0.75rem",
            fontSize: "0.8125rem",
            marginBottom: "0.75rem",
          }}
        >
          {error}
        </div>
      )}

      {/* Buttons */}
      <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss update notification"
          style={{
            padding: "0.375rem 0.875rem",
            borderRadius: "0.375rem",
            fontSize: "0.875rem",
            background: "transparent",
            border: "1px solid #475569",
            color: "#94a3b8",
            cursor: "pointer",
          }}
        >
          Dismiss
        </button>
        <button
          type="button"
          onClick={handleUpdate}
          disabled={isLoading}
          aria-label={isLoading ? "Applying update…" : "Apply update now"}
          aria-busy={isLoading}
          style={{
            padding: "0.375rem 0.875rem",
            borderRadius: "0.375rem",
            fontSize: "0.875rem",
            background: isLoading ? "#334155" : "#3b82f6",
            border: "none",
            color: isLoading ? "#64748b" : "#fff",
            cursor: isLoading ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            gap: "0.375rem",
          }}
        >
          {isLoading && (
            <span
              aria-hidden="true"
              style={{
                display: "inline-block",
                width: "0.875rem",
                height: "0.875rem",
                border: "2px solid #64748b",
                borderTopColor: "#94a3b8",
                borderRadius: "50%",
                animation: "sw-spin 0.7s linear infinite",
              }}
            />
          )}
          {isLoading ? "Updating…" : "Update"}
        </button>
      </div>

      {/* Spinner keyframes injected once */}
      <style>{`@keyframes sw-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
