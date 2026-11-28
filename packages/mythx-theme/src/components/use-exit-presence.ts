/**
 * useExitPresence — internal exit-presence state shared by Dialog and Drawer
 * (#1139). Not exported from the package barrel.
 *
 * `present` outlives `open` by the exit animation: under a motion runtime
 * AnimatePresence keeps the surface on screen after `open` turns false, so
 * the focus trap (and with it focus restoration) must stay active until
 * `onExitComplete`. Otherwise Tab would escape and focus would jump back to
 * the opener while the surface is still visibly animating out. `present`
 * turns true in the same render as `open`, so initial focus is unchanged.
 */

"use client";

import * as React from "react";

/**
 * Default upper bound on an animated exit before the hook ends it on its own.
 *
 * A custom `GlyphMotionRuntime` (public API) may never call
 * `onExitComplete`; without a fallback `present` would stay true forever and
 * the focus trap, its trap-stack token and the focus restore would never end.
 * Every GlyphKit Dialog/Drawer exit transition (surface presets and overlay
 * in `motion/variants/dialog.ts`) runs `pixelDurations.fast` (100ms) with no
 * delay, so 1000ms is a full order of magnitude past the longest built-in
 * exit. A custom runtime with longer exits declares its bound through
 * `GlyphMotionRuntime.maxExitMs`, which Dialog and Drawer pass as
 * `fallbackMs` — so the fallback only fires for a runtime that drops the
 * callback, never mid-animation for one that runs long exits.
 */
export const EXIT_FALLBACK_MS = 1000;

export interface ExitPresence {
  /** True while open, and while an animated close is still exiting. */
  present: boolean;
  /** Pass to AnimatePresence's `onExitComplete`. */
  onExitComplete: () => void;
}

/**
 * @param open       the surface's `open` prop
 * @param animated   whether the close animates (a motion runtime is mounted);
 *                   a static close leaves nothing on screen, so `present`
 *                   turns false at once.
 * @param fallbackMs how long an animated exit may run before the hook ends
 *                   it without `onExitComplete` — the runtime's `maxExitMs`,
 *                   or {@link EXIT_FALLBACK_MS} when it declares none.
 */
export function useExitPresence(
  open: boolean,
  animated: boolean,
  fallbackMs: number = EXIT_FALLBACK_MS
): ExitPresence {
  const [exiting, setExiting] = React.useState(false);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    // Only an animated close leaves anything on screen; the static
    // fallback unmounts at once and restores immediately.
    setExiting(!open && animated);
  }

  const openRef = React.useRef(open);
  openRef.current = open;
  const onExitComplete = React.useCallback(() => {
    // A reopen mid-exit keeps the surface; don't end its trap session.
    if (!openRef.current) setExiting(false);
  }, []);

  // Fallback: end the exit after `fallbackMs` if the runtime never calls
  // onExitComplete. `exiting` only holds while closed, so a reopen (which
  // clears it), onExitComplete and unmount all clear the timer via cleanup.
  React.useEffect(() => {
    if (!exiting) return undefined;
    const timer = setTimeout(() => setExiting(false), fallbackMs);
    return () => clearTimeout(timer);
  }, [exiting, fallbackMs]);

  return { present: open || (exiting && animated), onExitComplete };
}
