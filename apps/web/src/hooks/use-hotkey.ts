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
  /** Ignore keydown auto-repeat (default: false). */
  ignoreRepeat?: boolean;
  /**
   * Stand down while a modal dialog is open (default: false). For page-level
   * shortcuts that must never act through a dialog: "Escape opens Settings"
   * would otherwise open the overlay on the same keypress that closes the
   * dialog, and the overlay then eats the next click (#694). "Open" means an
   * `aria-modal="true"` element was mounted when the key went down.
   */
  yieldToModals?: boolean;
}

/**
 * The WAI-ARIA modal contract. GlyphKit's `Dialog` / `AlertDialog` /
 * `Drawer` / `PixelDialog` (with its overlay) and the app's own modals
 * (e.g. `CreateWorldDialog`) all carry it while open, so it covers every
 * dialog however it treats Escape: closing on it, ignoring it (a forced
 * choice with `closeOnEscape={false}`), or never listening at all.
 */
const OPEN_MODAL_SELECTOR = '[aria-modal="true"]';

/**
 * Keydowns that began while a modal was open, read by `yieldToModals`.
 *
 * Sampled in the window CAPTURE phase — the first stop of every keydown,
 * before any dialog has reacted to it. Checking at bubble time instead is
 * order-dependent: a dialog's own window listener may run first and close
 * it, and for real key presses React commits that close in the microtask
 * checkpoint between listeners, so a later listener finds no dialog left.
 */
const keydownsUnderModal = new WeakSet<KeyboardEvent>();

function sampleModalAtKeydown(event: KeyboardEvent): void {
  if (document.querySelector(OPEN_MODAL_SELECTOR)) keydownsUnderModal.add(event);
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
 *
 * // Page-level Escape that must never act through an open dialog
 * useHotkey({ key: "Escape", yieldToModals: true }, openPauseMenu);
 * ```
 */
export function useHotkey(options: HotkeyOptions, callback: () => void): void {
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
    ignoreRepeat = false,
    yieldToModals = false,
  } = options;

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled) return;
      if (ignoreRepeat && event.repeat) return;
      if (yieldToModals && keydownsUnderModal.has(event)) return;

      // Skip if user is typing in an input/textarea
      const target = event.target as HTMLElement;
      const isInputField =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

      // Allow Escape in input fields, but not other hotkeys
      if (isInputField && key !== "Escape") return;

      // Check modifiers (metaKey = Cmd on Mac, ctrlKey = Ctrl on Windows)
      const ctrlOrCmd = event.metaKey || event.ctrlKey;
      const ctrlMatch = ctrl ? ctrlOrCmd : !ctrlOrCmd;
      const shiftMatch = shift ? event.shiftKey : !event.shiftKey;
      const altMatch = alt ? event.altKey : !event.altKey;

      // Check key match (case-insensitive for letters)
      const keyMatch = event.key.toLowerCase() === key.toLowerCase() || event.key === key;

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
    [key, ctrl, shift, alt, enabled, preventDefault, stopPropagation, ignoreRepeat, yieldToModals]
  );

  useEffect(() => {
    if (!enabled) return;

    // A fresh wrapper per registration: adding the shared sampler itself
    // would be deduped by the DOM, so one hook's cleanup would unhook it
    // for every other yielding hotkey.
    const sample = (event: KeyboardEvent) => sampleModalAtKeydown(event);
    if (yieldToModals) window.addEventListener("keydown", sample, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", sample, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [handleKeyDown, enabled, yieldToModals]);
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
export function useHotkeys(hotkeys: Array<[HotkeyOptions, () => void]>): void {
  const callbacksRef = useRef(hotkeys);
  callbacksRef.current = hotkeys;

  useEffect(() => {
    const sample = (event: KeyboardEvent) => {
      if (callbacksRef.current.some(([options]) => options.yieldToModals)) {
        sampleModalAtKeydown(event);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      // Skip if user is typing in an input/textarea (except Escape)
      const target = event.target as HTMLElement;
      const isInputField =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

      for (const [options, callback] of callbacksRef.current) {
        const {
          key,
          ctrl = false,
          shift = false,
          alt = false,
          enabled = true,
          preventDefault = true,
          stopPropagation = false,
          ignoreRepeat = false,
          yieldToModals = false,
        } = options;

        if (!enabled) continue;
        if (ignoreRepeat && event.repeat) continue;
        if (yieldToModals && keydownsUnderModal.has(event)) continue;
        if (isInputField && key !== "Escape") continue;

        const ctrlOrCmd = event.metaKey || event.ctrlKey;
        const ctrlMatch = ctrl ? ctrlOrCmd : !ctrlOrCmd;
        const shiftMatch = shift ? event.shiftKey : !event.shiftKey;
        const altMatch = alt ? event.altKey : !event.altKey;
        const keyMatch = event.key.toLowerCase() === key.toLowerCase() || event.key === key;

        if (keyMatch && ctrlMatch && shiftMatch && altMatch) {
          if (preventDefault) event.preventDefault();
          if (stopPropagation) event.stopPropagation();
          callback();
          return; // First match wins
        }
      }
    };

    window.addEventListener("keydown", sample, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", sample, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);
}
