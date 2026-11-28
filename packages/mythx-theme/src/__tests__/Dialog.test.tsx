// @vitest-environment jsdom
/**
 * Dialog overlay click: it requests close only while the dialog is open.
 * Since #1146 the dialog stays mounted through its exit animation
 * (useExitPresence), so a click on the fading overlay must not call onClose
 * a second time — the same guard Escape already has.
 * Also: accessible naming from DialogTitle, and DialogClose.
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogHeader,
  DialogTitle,
} from "../components/Dialog.js";
import { MotionRuntimeProvider } from "../motion-runtime/index.js";
import { finishExit, getPendingExit, heldExitRuntime, resetPendingExit } from "./motion-harness.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetPendingExit();
});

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
    expect(getPendingExit()).not.toBeNull();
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

describe("DialogClose", () => {
  function ControlledDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
    const [open, setOpen] = React.useState(true);
    const setOpenAndReport = (next: boolean) => {
      setOpen(next);
      onOpenChange(next);
    };
    return (
      <MotionRuntimeProvider runtime={heldExitRuntime}>
        <Dialog open={open} onClose={() => setOpenAndReport(false)}>
          <DialogHeader>
            <DialogTitle>Confirm action</DialogTitle>
            <DialogClose onClose={() => setOpenAndReport(false)} />
          </DialogHeader>
          <DialogBody>
            <button type="button">First</button>
          </DialogBody>
        </Dialog>
      </MotionRuntimeProvider>
    );
  }

  it("renders as a button with an accessible name", () => {
    render(<ControlledDialog onOpenChange={() => {}} />);
    const close = screen.getByRole("button", { name: "Close dialog" });
    expect(close.tagName).toBe("BUTTON");
    expect(close.getAttribute("type")).toBe("button");
  });

  it("an explicit aria-label overrides the default name", () => {
    render(
      <Dialog open onClose={() => {}} aria-label="Confirm">
        <DialogClose aria-label="Dismiss" />
      </Dialog>
    );
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close dialog" })).toBeNull();
  });

  it("clicking it closes the dialog via onOpenChange(false)", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<ControlledDialog onOpenChange={onOpenChange} />);
    await user.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    // The surface stays mounted through its exit animation, then unmounts.
    expect(getPendingExit()).not.toBeNull();
    finishExit();
    expect(screen.queryByRole("dialog", { name: "Confirm action" })).toBeNull();
  });

  it("runs the caller's onClick before onClose", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    render(
      <Dialog open onClose={() => {}} aria-label="Confirm">
        <DialogClose onClick={() => calls.push("click")} onClose={() => calls.push("close")} />
      </Dialog>
    );
    await user.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(calls).toEqual(["click", "close"]);
  });
});
