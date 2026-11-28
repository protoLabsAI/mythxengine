// @vitest-environment jsdom
/**
 * Dialog overlay click: it requests close only while the dialog is open.
 * Since #1146 the dialog stays mounted through its exit animation
 * (useExitPresence), so a click on the fading overlay must not call onClose
 * a second time — the same guard Escape already has.
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "../components/Dialog.js";
import {
  MotionRuntimeProvider,
  stripMotionProps,
  type GlyphMotionPassthroughProps,
  type GlyphMotionRuntime,
} from "../motion-runtime/index.js";

/*
 * A hand-driven stand-in for framer-motion: its AnimatePresence keeps the
 * last children mounted after they are removed and finishes the exit only
 * when the test calls `finishExit()`, so the "still exiting" window is
 * deterministic.
 */

let pendingExit: (() => void) | null = null;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  pendingExit = null;
});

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
      <Dialog
        open={open}
        onClose={onClose}
        closeOnOverlayClick={closeOnOverlayClick}
        aria-label="Confirm"
      >
        <DialogBody>
          <button type="button">First</button>
        </DialogBody>
      </Dialog>
    </MotionRuntimeProvider>
  );
}

/** The overlay is the surface's previous sibling. */
function getOverlay(): HTMLElement {
  const overlay = screen.getByRole("dialog", { name: "Confirm" }).previousElementSibling;
  if (!(overlay instanceof HTMLElement)) throw new Error("no overlay rendered");
  return overlay;
}

describe("Dialog overlay click", () => {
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

  it("does not call onClose on a click while the dialog is exiting", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const view = render(<OverlayHarness open onClose={onClose} />);
    view.rerender(<OverlayHarness open={false} onClose={onClose} />);
    // Mid-exit: the overlay is still mounted.
    expect(pendingExit).not.toBeNull();
    await user.click(getOverlay());
    expect(onClose).not.toHaveBeenCalled();
    finishExit();
    expect(screen.queryByRole("dialog", { name: "Confirm" })).toBeNull();
  });

  it("without a motion runtime, calls onClose once on an overlay click", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} aria-label="Confirm">
        <DialogBody>
          <button type="button">First</button>
        </DialogBody>
      </Dialog>
    );
    await user.click(getOverlay());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("Dialog accessible name", () => {
  function TitledDialog(props: {
    "aria-label"?: string;
    "aria-labelledby"?: string;
    titleId?: string;
  }) {
    const { titleId, ...labelProps } = props;
    return (
      <Dialog open onClose={() => {}} {...labelProps}>
        <DialogHeader>
          <DialogTitle id={titleId}>Confirm action</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <span id="external-label">Other label</span>
          <button type="button">First</button>
        </DialogBody>
      </Dialog>
    );
  }

  it("takes its name from a rendered DialogTitle with no aria props", () => {
    render(<TitledDialog />);
    expect(screen.getByRole("dialog", { name: "Confirm action" })).toBeTruthy();
  });

  it("takes its name from a DialogTitle under a motion runtime", () => {
    render(
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <TitledDialog />
      </MotionRuntimeProvider>
    );
    expect(screen.getByRole("dialog", { name: "Confirm action" })).toBeTruthy();
  });

  it("follows a DialogTitle's explicit id", () => {
    render(<TitledDialog titleId="my-title" />);
    const dialog = screen.getByRole("dialog", { name: "Confirm action" });
    expect(dialog.getAttribute("aria-labelledby")).toBe("my-title");
  });

  it("an explicit aria-label wins over the title", () => {
    render(<TitledDialog aria-label="Explicit name" />);
    const dialog = screen.getByRole("dialog", { name: "Explicit name" });
    expect(dialog.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("an explicit aria-labelledby wins over the title", () => {
    render(<TitledDialog aria-labelledby="external-label" />);
    const dialog = screen.getByRole("dialog", { name: "Other label" });
    expect(dialog.getAttribute("aria-labelledby")).toBe("external-label");
  });

  it("sets no aria-labelledby when no DialogTitle is rendered", () => {
    render(
      <Dialog open onClose={() => {}}>
        <DialogBody>
          <button type="button">First</button>
        </DialogBody>
      </Dialog>
    );
    expect(screen.getByRole("dialog").hasAttribute("aria-labelledby")).toBe(false);
  });

  it("a DialogTitle outside a Dialog renders without a generated id", () => {
    render(<DialogTitle>Loose title</DialogTitle>);
    expect(screen.getByRole("heading", { name: "Loose title" }).hasAttribute("id")).toBe(false);
  });
});
