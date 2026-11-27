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
 * `useFocusTrap` is exported from the package index so docked surfaces
 * (not only modals) can join the same stack; the stack itself stays
 * internal.
 */

"use client";

import * as React from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

/**
 * `querySelectorAll` also returns controls hidden by a parent or by CSS.
 * Native Tab navigation skips those nodes, so treating one as the final
 * focusable control would let focus escape instead of wrapping. Walk the
 * ancestor chain because a tab panel commonly hides a whole subtree.
 */
function isRendered(element: HTMLElement, container: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    if (
      current.hidden ||
      current.hasAttribute("inert") ||
      current.getAttribute("aria-hidden") === "true"
    ) {
      return false;
    }
    if (view) {
      const style = view.getComputedStyle(current);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    if (current === container) break;
  }
  return true;
}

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
  initialFocusRef?: React.RefObject<HTMLElement | null>,
  onEscape?: () => void
) {
  // Keep the registration stable across renders while letting Escape call
  // the latest consumer handler (which may close over changing form state).
  const onEscapeRef = React.useRef(onEscape);
  onEscapeRef.current = onEscape;

  React.useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const token = {};
    trapStack.push(token);

    const previouslyFocused = document.activeElement as HTMLElement | null;

    const getFocusable = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) =>
          element.tabIndex >= 0 && !element.matches(":disabled") && isRendered(element, container)
      );

    const initial = initialFocusRef?.current ?? getFocusable()[0] ?? container;
    initial.focus();

    const handleTab = (e: KeyboardEvent) => {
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

    const handleEscape = (e: KeyboardEvent) => {
      // Escape follows the same stack as Tab: a nested modal owns the
      // press exclusively, leaving every covered modal mounted. Bubble
      // phase is intentional so a combobox/popover inside the dialog can
      // consume Escape first.
      if (trapStack[trapStack.length - 1] !== token) return;
      if (e.key !== "Escape" || !onEscapeRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      // A held key emits a new keydown after the child dialog has closed.
      // Consume that repeat at the newly exposed parent without closing a
      // second modal layer from the same physical keypress.
      if (e.repeat) return;
      onEscapeRef.current();
    };

    document.addEventListener("keydown", handleTab, true);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("keydown", handleTab, true);
      document.removeEventListener("keydown", handleEscape);
      // Remove by identity (not pop) — traps may deactivate out of order.
      const index = trapStack.indexOf(token);
      if (index !== -1) trapStack.splice(index, 1);
      previouslyFocused?.focus?.();
    };
    // Depends on `active` only — the refs are stable containers.
  }, [active]);
}
