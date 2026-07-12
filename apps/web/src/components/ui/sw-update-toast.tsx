"use client";

import { type JSX, useCallback, useEffect, useRef, useState } from "react";
import { PixelToast } from "@mythxengine/glyphkit";
import { GlyphMotionProvider } from "@mythxengine/glyphkit/motion";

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
 * - Pixel entrance/exit animation via PixelToast
 * - Accessible via role="status" and aria-live="polite"
 */
export function SWUpdateToast({
  isOpen,
  onDismiss,
  onUpdate,
  isLoading,
  error,
}: SWUpdateToastProps): JSX.Element {
  const [dismissed, setDismissed] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_INITIAL);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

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

  return (
    // This toast mounts in the root layout, outside SettingsProviders, so it
    // brings its own GlyphMotionProvider to keep the slide-up animation.
    <GlyphMotionProvider>
      <PixelToast
        open={isOpen && !dismissed}
        title="Update Available"
        message="A new version is ready."
        countdown={countdown}
        error={error}
        loading={isLoading}
        actionLabel="UPDATE"
        onAction={handleUpdate}
        dismissLabel="DISMISS"
        onDismiss={handleDismiss}
        onMouseEnter={handleMouseEnterOrMove}
        onMouseMove={handleMouseEnterOrMove}
        onFocus={handleFocus}
      />
    </GlyphMotionProvider>
  );
}
