/**
 * focus-trap — internal shared focus containment for modal surfaces.
 *
 * One module-level trap stack coordinates every active trap in the app:
 * `AlertDialog` (always trapped, per the APG alertdialog pattern) and
 * `Dialog` (opt-in via `trapFocus`, used by `CommandDialog`) register on
 * the SAME stack, so stacked modal surfaces compose — only the topmost
 * trap owns Tab, lower traps suspend while covered and resume when the
 * traps above them deactivate. Without the shared stack, a Dialog over an
 * AlertDialog (or vice versa) would each grab Tab in a document-capture
 * listener and fight.
 *
 * Intentionally not exported from the package index — internal plumbing
 * (same posture as listbox-core).
 */

"use client";

import * as React from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

/**
 * Trap stack — module-level registry coordinating stacked focus traps.
 * Every active `useFocusTrap` registers a token; only the TOPMOST trap
 * handles Tab. Lower traps stay mounted but suspended while covered, and
 * resume automatically when the traps above them deactivate. Without this,
 * stacked traps each grab Tab in a document-capture listener and
 * fight — forward Tab could never reach the top dialog's confirm button.
 */
const trapStack: object[] = [];

/**
 * Trap Tab/Shift+Tab inside `containerRef` while `active` AND topmost on
 * the trap stack; focuses `initialFocusRef` (or the first focusable
 * element) on activation and restores focus to the previously focused
 * element on deactivation.
 */
export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  active: boolean,
  initialFocusRef?: React.RefObject<HTMLElement | null>
) {
  React.useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const token = {};
    trapStack.push(token);

    const previouslyFocused = document.activeElement as HTMLElement | null;

    const getFocusable = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

    const initial = initialFocusRef?.current ?? getFocusable()[0] ?? container;
    initial.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      // Suspended while covered by a newer trap — the topmost owns Tab.
      if (trapStack[trapStack.length - 1] !== token) return;
      if (e.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement as HTMLElement | null;
      const inside = current !== null && container.contains(current);
      if (e.shiftKey) {
        if (!inside || current === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || current === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      // Remove by identity (not pop) — traps may deactivate out of order.
      const index = trapStack.indexOf(token);
      if (index !== -1) trapStack.splice(index, 1);
      previouslyFocused?.focus?.();
    };
    // Depends on `active` only — the refs are stable containers.
  }, [active]);
}
