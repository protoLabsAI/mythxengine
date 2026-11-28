/**
 * focus-trap — internal shared focus containment for modal surfaces.
 *
 * One module-level trap stack coordinates every active trap in the app:
 * every `Dialog` (always trapped while open — including `AlertDialog` and
 * `CommandDialog`, which compose it) and any docked surface register on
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

/** Tabbable-candidate selector, shared with the non-modal Popover. Internal — not in the package barrel. */
export const FOCUSABLE_SELECTOR = [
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

/** Current trap-stack depth. Internal (not re-exported from the package index); for tests. */
export function getTrapStackDepth(): number {
  return trapStack.length;
}

/**
 * One activation of a trap: its stack token and the element to restore
 * focus to. A session outlives container re-binds — it starts when the
 * trap first binds while active and ends only when `active` turns false
 * (or the owner unmounts).
 */
interface TrapSession {
  token: object;
  previouslyFocused: HTMLElement | null;
}

/**
 * Trap Tab/Shift+Tab inside `containerRef` while `active` AND topmost on
 * the trap stack; focuses `initialFocusRef` (or the first focusable
 * element) on activation and restores focus to the previously focused
 * element on deactivation.
 *
 * If the container element is replaced while the trap stays active (a
 * keyed remount, for example), the trap re-binds to the new element: the
 * listeners closing over the old node are removed, focus moves into the
 * new container, and the activation's stack token and restore target are
 * kept, so the eventual deactivation still returns focus to the element
 * focused before the trap first activated.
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

  const sessionRef = React.useRef<TrapSession | null>(null);

  // The binding currently attached: the element its listeners close over
  // and how to detach them. A ref object never changes identity but the
  // element it points at can (a keyed remount), so the binding effect
  // below compares elements itself instead of relying on deps.
  const bindingRef = React.useRef<{ element: HTMLElement; detach: () => void } | null>(null);

  // Session lifetime — tied to `active` only. Its cleanup is the single
  // place that leaves the trap stack and restores focus, so a container
  // re-bind (handled by the binding effect) does neither. It also detaches
  // the live binding, so deactivation and unmount leave no listeners.
  React.useEffect(() => {
    if (!active) return;
    return () => {
      bindingRef.current?.detach();
      bindingRef.current = null;
      const session = sessionRef.current;
      sessionRef.current = null;
      if (!session) return;
      // Remove by identity (not pop) — traps may deactivate out of order.
      const index = trapStack.indexOf(session.token);
      if (index !== -1) trapStack.splice(index, 1);
      session.previouslyFocused?.focus?.();
    };
  }, [active]);

  // Binding — runs after every commit (no deps) and re-binds only when the
  // container ELEMENT differs from the bound one. It binds in the same
  // commit that activates the trap, so initial focus still lands before
  // any effect the caller declares after this hook (DecisionPanel's
  // error-refocus relies on that order).
  React.useEffect(() => {
    const container = active ? containerRef.current : null;
    if (bindingRef.current?.element === container) return;
    bindingRef.current?.detach();
    bindingRef.current = null;
    if (!container) return;

    let session = sessionRef.current;
    if (!session) {
      session = {
        token: {},
        previouslyFocused: document.activeElement as HTMLElement | null,
      };
      sessionRef.current = session;
      trapStack.push(session.token);
    }
    const { token } = session;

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
    bindingRef.current = {
      element: container,
      detach: () => {
        document.removeEventListener("keydown", handleTab, true);
        document.removeEventListener("keydown", handleEscape);
      },
    };
    // No deps on purpose: `active` and the current element of
    // `containerRef` are compared against `bindingRef` above, so an
    // unchanged trap is a no-op and a replaced element detaches and
    // re-binds. `initialFocusRef` and `onEscapeRef` are read through refs.
  });
}
