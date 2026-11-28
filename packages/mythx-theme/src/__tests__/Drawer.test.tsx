// @vitest-environment jsdom
/**
 * Drawer is a modal surface (#1123): it traps focus while open, exposes
 * role="dialog" + aria-modal="true", stays modal without its overlay,
 * restores focus on close, and closes on Escape unless opted out. The trap
 * and Escape both go through the shared `useFocusTrap` stack (#1015).
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Drawer, DrawerBody, DrawerHeader, DrawerTitle } from "../components/Drawer.js";
import { getTrapStackDepth } from "../components/focus-trap.js";
import {
  MotionRuntimeProvider,
  stripMotionProps,
  type GlyphMotionPassthroughProps,
  type GlyphMotionRuntime,
} from "../motion-runtime/index.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Harness({
  open,
  onClose,
  showOverlay,
  closeOnEscape,
}: {
  open: boolean;
  onClose?: () => void;
  showOverlay?: boolean;
  closeOnEscape?: boolean;
}) {
  return (
    <>
      <button type="button">Opener</button>
      <Drawer
        open={open}
        onClose={onClose}
        showOverlay={showOverlay}
        closeOnEscape={closeOnEscape}
        aria-label="Inventory"
      >
        <DrawerHeader>
          <DrawerTitle>Inventory</DrawerTitle>
        </DrawerHeader>
        <DrawerBody>
          <button type="button">First</button>
          <button type="button">Middle</button>
          <button type="button">Last</button>
        </DrawerBody>
      </Drawer>
      <button type="button">Outside</button>
    </>
  );
}

/** Tab and Shift+Tab wrap within the drawer and never reach the page. */
async function expectTabTrapped(user: ReturnType<typeof userEvent.setup>) {
  const first = screen.getByRole("button", { name: "First" });
  const middle = screen.getByRole("button", { name: "Middle" });
  const last = screen.getByRole("button", { name: "Last" });
  const surface = screen.getByRole("dialog", { name: "Inventory" });

  expect(document.activeElement).toBe(first);

  await user.tab();
  expect(document.activeElement).toBe(middle);
  await user.tab();
  expect(document.activeElement).toBe(last);
  await user.tab();
  expect(document.activeElement).toBe(first);

  await user.tab({ shift: true });
  expect(document.activeElement).toBe(last);
  await user.tab({ shift: true });
  expect(document.activeElement).toBe(middle);

  expect(surface.contains(document.activeElement)).toBe(true);
}

describe("Drawer modal behaviour", () => {
  it("moves focus into the surface on open and keeps Tab/Shift+Tab inside", async () => {
    const user = userEvent.setup();
    const view = render(<Harness open={false} />);
    screen.getByRole("button", { name: "Opener" }).focus();

    view.rerender(<Harness open />);
    expect(getTrapStackDepth()).toBe(1);
    await expectTabTrapped(user);
  });

  it('renders the surface with role="dialog" and aria-modal="true"', () => {
    render(<Harness open />);
    const surface = screen.getByRole("dialog", { name: "Inventory" });
    expect(surface.getAttribute("aria-modal")).toBe("true");
  });

  it("still traps focus with showOverlay={false} — it is modal either way", async () => {
    const user = userEvent.setup();
    const view = render(<Harness open={false} showOverlay={false} />);
    screen.getByRole("button", { name: "Opener" }).focus();

    view.rerender(<Harness open showOverlay={false} />);
    const surface = screen.getByRole("dialog", { name: "Inventory" });
    expect(surface.getAttribute("aria-modal")).toBe("true");
    // No overlay sibling is rendered next to the surface.
    expect(surface.previousElementSibling).toBe(screen.getByRole("button", { name: "Opener" }));
    expect(getTrapStackDepth()).toBe(1);
    await expectTabTrapped(user);
  });

  it("returns focus to the previously focused element on close", () => {
    const view = render(<Harness open={false} />);
    const opener = screen.getByRole("button", { name: "Opener" });
    opener.focus();

    view.rerender(<Harness open />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First" }));

    view.rerender(<Harness open={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("calls onClose on Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness open onClose={onClose} />);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not call onClose on Escape when closeOnEscape={false}", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Harness open onClose={onClose} closeOnEscape={false} />);

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    // The drawer stays open and keeps trapping focus.
    expect(screen.getByRole("dialog", { name: "Inventory" })).toBeTruthy();
    expect(getTrapStackDepth()).toBe(1);
  });
});

/*
 * Under a motion runtime the drawer keeps its trap through the exit
 * animation, like Dialog (#1139 item 1). The runtime is a hand-driven
 * stand-in for framer-motion: its AnimatePresence keeps the last children
 * mounted after they are removed and finishes the exit only when the test
 * calls `finishExit()`, so the "still exiting" window is deterministic.
 */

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

function StatefulHarness({ onCloseSpy }: { onCloseSpy?: () => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open drawer
      </button>
      <button type="button" onClick={() => setOpen(true)}>
        Reopen
      </button>
      <Drawer
        open={open}
        onClose={() => {
          onCloseSpy?.();
          setOpen(false);
        }}
        aria-label="Inventory"
      >
        <DrawerBody>
          <button type="button">First</button>
          <button type="button" onClick={() => setOpen(false)}>
            Close
          </button>
        </DrawerBody>
      </Drawer>
      <button type="button">Outside</button>
    </>
  );
}

describe("Drawer keeps its trap through the exit animation", () => {
  afterEach(() => {
    pendingExit = null;
  });

  it("keeps focus trapped and off the opener until onExitComplete, then restores it", async () => {
    const user = userEvent.setup();
    render(
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <StatefulHarness />
      </MotionRuntimeProvider>
    );
    const opener = screen.getByRole("button", { name: "Open drawer" });
    await user.click(opener);
    const first = screen.getByRole("button", { name: "First" });
    const close = screen.getByRole("button", { name: "Close" });
    expect(document.activeElement).toBe(first);
    expect(getTrapStackDepth()).toBe(1);

    await user.click(close);
    // Still on screen, mid-exit: focus has not jumped to the opener and the
    // trap is still registered.
    const surface = screen.getByRole("dialog", { name: "Inventory" });
    expect(pendingExit).not.toBeNull();
    expect(document.activeElement).not.toBe(opener);
    expect(document.activeElement).toBe(close);
    expect(getTrapStackDepth()).toBe(1);
    // Tab still wraps inside the exiting panel instead of escaping to the page.
    await user.tab();
    expect(document.activeElement).toBe(first);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(close);
    expect(surface.contains(document.activeElement)).toBe(true);

    finishExit();
    expect(screen.queryByRole("dialog", { name: "Inventory" })).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("Escape mid-exit does not call onClose a second time", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <StatefulHarness onCloseSpy={onClose} />
      </MotionRuntimeProvider>
    );
    await user.click(screen.getByRole("button", { name: "Open drawer" }));
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    // Exiting: still mounted and trapped, but Escape no longer requests close.
    expect(screen.getByRole("dialog", { name: "Inventory" })).toBeTruthy();
    expect(getTrapStackDepth()).toBe(1);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    finishExit();
    expect(getTrapStackDepth()).toBe(0);
  });

  it("a reopen mid-exit keeps the original restore target", async () => {
    const user = userEvent.setup();
    render(
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <StatefulHarness />
      </MotionRuntimeProvider>
    );
    const opener = screen.getByRole("button", { name: "Open drawer" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(pendingExit).not.toBeNull();

    act(() => screen.getByRole("button", { name: "Reopen" }).click());
    expect(pendingExit).toBeNull();
    expect(getTrapStackDepth()).toBe(1);

    await user.click(screen.getByRole("button", { name: "Close" }));
    finishExit();
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("without a motion runtime, focus returns to the opener as soon as the drawer closes", async () => {
    const user = userEvent.setup();
    render(<StatefulHarness />);
    const opener = screen.getByRole("button", { name: "Open drawer" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(getTrapStackDepth()).toBe(0);
  });
});

/*
 * The overlay requests close only while the drawer is open: mid-exit it is
 * still mounted (fading out), and a click on it must not call onClose again.
 */
function OverlayHarness({
  open,
  onClose,
  closeOnOverlayClick,
}: {
  open: boolean;
  onClose: () => void;
  closeOnOverlayClick?: boolean;
}) {
  return (
    <MotionRuntimeProvider runtime={heldExitRuntime}>
      <Drawer
        open={open}
        onClose={onClose}
        closeOnOverlayClick={closeOnOverlayClick}
        aria-label="Inventory"
      >
        <DrawerBody>
          <button type="button">First</button>
        </DrawerBody>
      </Drawer>
    </MotionRuntimeProvider>
  );
}

/** The overlay is the surface's previous sibling. */
function getOverlay(): HTMLElement {
  const overlay = screen.getByRole("dialog", { name: "Inventory" }).previousElementSibling;
  if (!(overlay instanceof HTMLElement)) throw new Error("no overlay rendered");
  return overlay;
}

describe("Drawer overlay click", () => {
  afterEach(() => {
    pendingExit = null;
  });

  it("calls onClose once when open (closeOnOverlayClick defaults to true)", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<OverlayHarness open onClose={onClose} />);
    await user.click(getOverlay());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not call onClose with closeOnOverlayClick={false}", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<OverlayHarness open onClose={onClose} closeOnOverlayClick={false} />);
    await user.click(getOverlay());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not call onClose on a click while the drawer is exiting", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const view = render(<OverlayHarness open onClose={onClose} />);
    view.rerender(<OverlayHarness open={false} onClose={onClose} />);
    // Mid-exit: the overlay is still mounted.
    expect(pendingExit).not.toBeNull();
    await user.click(getOverlay());
    expect(onClose).not.toHaveBeenCalled();
    finishExit();
    expect(screen.queryByRole("dialog", { name: "Inventory" })).toBeNull();
  });

  it("without a motion runtime, calls onClose once on an overlay click", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} aria-label="Inventory">
        <DrawerBody>
          <button type="button">First</button>
        </DrawerBody>
      </Drawer>
    );
    await user.click(getOverlay());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
