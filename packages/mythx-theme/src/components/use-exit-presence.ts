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
 * Upper bound on an animated exit before the hook ends it on its own.
 *
 * A custom `GlyphMotionRuntime` (public API) may never call
 * `onExitComplete`; without a fallback `present` would stay true forever and
 * the focus trap, its trap-stack token and the focus restore would never end.
 * Every Dialog/Drawer exit transition (surface presets and overlay in
 * `motion/variants/dialog.ts`) runs `pixelDurations.fast` (100ms) with no
 * delay, so 1000ms is a full order of magnitude past the longest real exit:
 * a well-behaved runtime always ends the exit first, and the fallback only
 * ever fires for a runtime that drops the callback.
 */
export const EXIT_FALLBACK_MS = 1000;

export interface ExitPresence {
  /** True while open, and while an animated close is still exiting. */
  present: boolean;
  /** Pass to AnimatePresence's `onExitComplete`. */
  onExitComplete: () => void;
}

/**
 * @param open     the surface's `open` prop
 * @param animated whether the close animates (a motion runtime is mounted);
 *                 a static close leaves nothing on screen, so `present`
 *                 turns false at once.
 */
export function useExitPresence(open: boolean, animated: boolean): ExitPresence {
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

  // Fallback: end the exit after EXIT_FALLBACK_MS if the runtime never calls
  // onExitComplete. `exiting` only holds while closed, so a reopen (which
  // clears it), onExitComplete and unmount all clear the timer via cleanup.
  React.useEffect(() => {
    if (!exiting) return undefined;
    const timer = setTimeout(() => setExiting(false), EXIT_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [exiting]);

  return { present: open || (exiting && animated), onExitComplete };
}
