// @vitest-environment jsdom
/**
 * Dialog returns focus only after its exit animation completes (#1035
 * item 1). Under a motion runtime AnimatePresence keeps the surface on
 * screen after `open` turns false; restoring focus at that moment made it
 * jump to the opener while the dialog was still visibly animating out.
 *
 * The runtime here is a hand-driven stand-in for framer-motion: its
 * AnimatePresence keeps the last children mounted after they are removed
 * and finishes the exit only when the test calls `finishExit()`, so the
 * "still exiting" window is deterministic instead of timer-bound.
 */

import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Dialog } from "../components/Dialog.js";
import { getTrapStackDepth } from "../components/focus-trap.js";
import { GlyphMotionProvider } from "../motion/GlyphMotionProvider.js";
import {
  MotionRuntimeProvider,
  stripMotionProps,
  type GlyphMotionPassthroughProps,
  type GlyphMotionRuntime,
} from "../motion-runtime/index.js";

afterEach(cleanup);

let pendingExit: (() => void) | null = null;

/** Complete the exit animation currently held by the fake AnimatePresence. */
function finishExit() {
  const complete = pendingExit;
  pendingExit = null;
  if (!complete) throw new Error("no exit animation is pending");
  act(() => complete());
}

function FakeAnimatePresence({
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

const FakeDiv = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & GlyphMotionPassthroughProps
>((props, ref) => <div ref={ref} {...stripMotionProps(props)} />);
FakeDiv.displayName = "FakeDiv";

const FakeSpan = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement> & GlyphMotionPassthroughProps
>((props, ref) => <span ref={ref} {...stripMotionProps(props)} />);
FakeSpan.displayName = "FakeSpan";

const FakeButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & GlyphMotionPassthroughProps
>((props, ref) => <button ref={ref} {...stripMotionProps(props)} />);
FakeButton.displayName = "FakeButton";

const heldExitRuntime: GlyphMotionRuntime = {
  motion: { div: FakeDiv, span: FakeSpan, button: FakeButton },
  AnimatePresence: FakeAnimatePresence,
};

function Harness() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <button type="button" onClick={() => setOpen(true)}>
        Reopen
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} aria-label="Ledger">
        <button type="button" onClick={() => setOpen(false)}>
          Close
        </button>
      </Dialog>
    </>
  );
}

describe("Dialog focus return waits for the exit animation", () => {
  afterEach(() => {
    pendingExit = null;
  });

  it("keeps focus off the opener until onExitComplete, then restores it", async () => {
    const user = userEvent.setup();
    render(
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <Harness />
      </MotionRuntimeProvider>
    );
    const opener = screen.getByRole("button", { name: "Open dialog" });
    await user.click(opener);
    const close = screen.getByRole("button", { name: "Close" });
    expect(document.activeElement).toBe(close);
    expect(getTrapStackDepth()).toBe(1);

    await user.click(close);
    // Still on screen, mid-exit: focus has not jumped to the opener and the
    // trap is still registered.
    expect(screen.getByRole("dialog", { name: "Ledger" })).toBeTruthy();
    expect(document.activeElement).not.toBe(opener);
    expect(document.activeElement).toBe(close);
    expect(getTrapStackDepth()).toBe(1);

    finishExit();
    expect(screen.queryByRole("dialog", { name: "Ledger" })).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("Escape mid-exit does not request close again", async () => {
    const user = userEvent.setup();
    let closes = 0;
    function CountingHarness() {
      const [open, setOpen] = React.useState(true);
      return (
        <Dialog
          open={open}
          onClose={() => {
            closes += 1;
            setOpen(false);
          }}
          aria-label="Ledger"
        >
          <button type="button">Inside</button>
        </Dialog>
      );
    }
    render(
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <CountingHarness />
      </MotionRuntimeProvider>
    );
    await user.keyboard("{Escape}");
    expect(closes).toBe(1);
    await user.keyboard("{Escape}");
    expect(closes).toBe(1);
    finishExit();
  });

  it("a reopen mid-exit keeps the original restore target", async () => {
    const user = userEvent.setup();
    render(
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <Harness />
      </MotionRuntimeProvider>
    );
    const opener = screen.getByRole("button", { name: "Open dialog" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(pendingExit).not.toBeNull();

    // Reopen while the exit is still held: the same trap session continues.
    act(() => screen.getByRole("button", { name: "Reopen" }).click());
    expect(pendingExit).toBeNull();
    expect(getTrapStackDepth()).toBe(1);

    await user.click(screen.getByRole("button", { name: "Close" }));
    finishExit();
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("without a motion runtime, focus returns as soon as the dialog closes", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open dialog" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("under the real framer-motion runtime, focus returns to the opener once the exit finishes", async () => {
    const user = userEvent.setup();
    render(
      <GlyphMotionProvider>
        <Harness />
      </GlyphMotionProvider>
    );
    const opener = screen.getByRole("button", { name: "Open dialog" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // AnimatePresence removes the surface node before it calls
    // onExitComplete; focus is restored a commit later, when `present`
    // flips false and the trap session's effect cleanup runs. So the
    // removal can be observed while focus is still on <body> — wait for
    // the restore rather than checking once (#1181).
    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
      expect(getTrapStackDepth()).toBe(0);
    });
  });
});
