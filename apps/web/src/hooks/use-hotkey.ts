"use client";

import { useEffect, useCallback, useRef } from "react";

export interface HotkeyOptions {
  /** The key to listen for (e.g., ",", "s", "Escape") */
  key: string;
  /** Require Ctrl key (Cmd on Mac) */
  ctrl?: boolean;
  /** Require Shift key */
  shift?: boolean;
  /** Require Alt key (Option on Mac) */
  alt?: boolean;
  /** Whether the hotkey is enabled (default: true) */
  enabled?: boolean;
  /** Prevent default browser behavior (default: true) */
  preventDefault?: boolean;
  /** Stop event propagation (default: false) */
  stopPropagation?: boolean;
}

/**
 * Hook to register a global keyboard hotkey
 *
 * Uses Cmd on Mac and Ctrl on Windows/Linux for the `ctrl` modifier.
 *
 * @example
 * ```tsx
 * // Cmd+, (Mac) / Ctrl+, (Windows) to open settings
 * useHotkey({ key: ",", ctrl: true }, () => setSettingsOpen(true));
 *
 * // Escape to close
 * useHotkey({ key: "Escape" }, () => setOpen(false), { enabled: isOpen });
 *
 * // Ctrl+Shift+D for debug
 * useHotkey({ key: "d", ctrl: true, shift: true }, toggleDebug);
 * ```
 */
export function useHotkey(
  options: HotkeyOptions,
  callback: () => void
): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  const {
    key,
    ctrl = false,
    shift = false,
    alt = false,
    enabled = true,
    preventDefault = true,
    stopPropagation = false,
  } = options;

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled) return;

      // Skip if user is typing in an input/textarea
      const target = event.target as HTMLElement;
      const isInputField =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable;

      // Allow Escape in input fields, but not other hotkeys
      if (isInputField && key !== "Escape") return;

      // Check modifiers (metaKey = Cmd on Mac, ctrlKey = Ctrl on Windows)
      const ctrlOrCmd = event.metaKey || event.ctrlKey;
      const ctrlMatch = ctrl ? ctrlOrCmd : !ctrlOrCmd;
      const shiftMatch = shift ? event.shiftKey : !event.shiftKey;
      const altMatch = alt ? event.altKey : !event.altKey;

      // Check key match (case-insensitive for letters)
      const keyMatch =
        event.key.toLowerCase() === key.toLowerCase() || event.key === key;

      if (keyMatch && ctrlMatch && shiftMatch && altMatch) {
        if (preventDefault) {
          event.preventDefault();
        }
        if (stopPropagation) {
          event.stopPropagation();
        }
        callbackRef.current();
      }
    },
    [key, ctrl, shift, alt, enabled, preventDefault, stopPropagation]
  );

  useEffect(() => {
    if (!enabled) return;

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown, enabled]);
}

/**
 * Hook to register multiple hotkeys at once
 *
 * @example
 * ```tsx
 * useHotkeys([
 *   [{ key: ",", ctrl: true }, openSettings],
 *   [{ key: "Escape" }, closeModal, { enabled: isModalOpen }],
 *   [{ key: "s", ctrl: true }, save],
 * ]);
 * ```
 */
export function useHotkeys(
  hotkeys: Array<[HotkeyOptions, () => void]>
): void {
  const callbacksRef = useRef(hotkeys);
  callbacksRef.current = hotkeys;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Skip if user is typing in an input/textarea (except Escape)
      const target = event.target as HTMLElement;
      const isInputField =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable;

      for (const [options, callback] of callbacksRef.current) {
        const {
          key,
          ctrl = false,
          shift = false,
          alt = false,
          enabled = true,
          preventDefault = true,
          stopPropagation = false,
        } = options;

        if (!enabled) continue;
        if (isInputField && key !== "Escape") continue;

        const ctrlOrCmd = event.metaKey || event.ctrlKey;
        const ctrlMatch = ctrl ? ctrlOrCmd : !ctrlOrCmd;
        const shiftMatch = shift ? event.shiftKey : !event.shiftKey;
        const altMatch = alt ? event.altKey : !event.altKey;
        const keyMatch =
          event.key.toLowerCase() === key.toLowerCase() || event.key === key;

        if (keyMatch && ctrlMatch && shiftMatch && altMatch) {
          if (preventDefault) event.preventDefault();
          if (stopPropagation) event.stopPropagation();
          callback();
          return; // First match wins
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
