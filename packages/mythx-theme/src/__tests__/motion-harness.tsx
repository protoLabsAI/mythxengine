/**
 * A hand-driven stand-in for framer-motion, shared by the Dialog and Drawer
 * tests: its AnimatePresence keeps the last children mounted after they are
 * removed and finishes the exit only when the test calls `finishExit()`, so
 * the "still exiting" window is deterministic.
 *
 * Wrap a surface in `<MotionRuntimeProvider runtime={heldExitRuntime}>`, read
 * the held exit with `getPendingExit()`, and call `resetPendingExit()` in an
 * `afterEach` so a held exit never leaks into the next test.
 */

import * as React from "react";
import { act } from "@testing-library/react";
import {
  stripMotionProps,
  type GlyphMotionPassthroughProps,
  type GlyphMotionRuntime,
} from "../motion-runtime/index.js";

let pendingExit: (() => void) | null = null;

/** The exit animation the fake AnimatePresence is holding, or null. */
export function getPendingExit(): (() => void) | null {
  return pendingExit;
}

/** Drop any held exit animation without completing it. */
export function resetPendingExit(): void {
  pendingExit = null;
}

/** Complete the exit animation currently held by the fake AnimatePresence. */
export function finishExit(): void {
  const complete = pendingExit;
  pendingExit = null;
  if (!complete) throw new Error("no exit animation is pending");
  act(() => complete());
}

export function FakeAnimatePresence({
  children,
  onExitComplete,
}: {
  children?: React.ReactNode;
  onExitComplete?: () => void;
}) {
  const hasChildren = children !== false && children !== null && children !== undefined;
  const lastChildren = React.useRef<React.ReactNode>(null);
  const [, forceRender] = React.useReducer((n: number) => n + 1, 0);
  if (hasChildren) lastChildren.current = children;

  React.useEffect(() => {
    if (hasChildren) {
      pendingExit = null;
      return;
    }
    if (lastChildren.current === null) return;
    pendingExit = () => {
      lastChildren.current = null;
      forceRender();
      onExitComplete?.();
    };
  }, [hasChildren, onExitComplete]);

  return <>{hasChildren ? children : lastChildren.current}</>;
}

export const FakeDiv = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & GlyphMotionPassthroughProps
>((props, ref) => <div ref={ref} {...stripMotionProps(props)} />);
FakeDiv.displayName = "FakeDiv";

export const FakeSpan = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement> & GlyphMotionPassthroughProps
>((props, ref) => <span ref={ref} {...stripMotionProps(props)} />);
FakeSpan.displayName = "FakeSpan";

export const FakeButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & GlyphMotionPassthroughProps
>((props, ref) => <button ref={ref} {...stripMotionProps(props)} />);
FakeButton.displayName = "FakeButton";

export const heldExitRuntime: GlyphMotionRuntime = {
  motion: { div: FakeDiv, span: FakeSpan, button: FakeButton },
  AnimatePresence: FakeAnimatePresence,
};
