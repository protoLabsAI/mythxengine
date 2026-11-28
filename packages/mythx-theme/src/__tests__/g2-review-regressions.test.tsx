// @vitest-environment jsdom
/**
 * Regression tests for the PR #611 review findings — each test reproduces
 * the reviewer's probe:
 *
 * 1. Escape layering: one Escape must close ONLY the topmost layer
 *    (menu-in-Dialog: Escape #1 closes the menu, Escape #2 the dialog) —
 *    all three menu consumers.
 * 2. Roving tab stop validity: Menubar starting with a disabled first
 *    menu stays keyboard-reachable; MenuList keeps a valid stop when
 *    items change.
 * 3. Stacked AlertDialog focus traps: only the topmost trap owns Tab;
 *    closing it resumes the lower trap and restores focus.
 * 4. Toast update(): a variant-only patch never clobbers an explicit
 *    duration; variant-derived durations still re-resolve.
 * 5. Tab-out closes menus (APG) — all three consumers.
 * 7. SegmentClock composes a consumer onKeyDown with Enter/Space
 *    activation instead of letting `{...props}` clobber it.
 *
 * (6 is a documentation-only finding — ContextMenu containing-block note.)
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import * as React from "react";
import { Dialog } from "../components/Dialog.js";
import { AlertDialog } from "../components/AlertDialog.js";
import { ContextMenu } from "../components/ContextMenu.js";
import { DropdownMenu, type DropdownMenuItem } from "../components/DropdownMenu.js";
import { Menubar } from "../components/Menubar.js";
import { ToastProvider, Toaster, useToast } from "../components/Toast.js";
import { SegmentClock } from "../components/SegmentClock.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/* ───────────────── 1. Escape layering: menu-in-Dialog ─────────────────── */

function HostDialog({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(true);
  return (
    <Dialog open={open} onClose={() => setOpen(false)} aria-label="Host dialog">
      {children}
    </Dialog>
  );
}

const hostDialog = () => screen.queryByRole("dialog", { name: "Host dialog" });

describe("Escape layering — topmost layer consumes Escape exclusively (finding 1)", () => {
  const items: DropdownMenuItem[] = [
    { label: "Inspect", onSelect: vi.fn() },
    { label: "Delete", onSelect: vi.fn(), danger: true },
  ];

  it("ContextMenu in a Dialog: Escape #1 closes only the menu, Escape #2 the dialog", async () => {
    const user = userEvent.setup();
    render(
      <HostDialog>
        <ContextMenu items={items}>
          <div>map tile</div>
        </ContextMenu>
      </HostDialog>
    );
    fireEvent.contextMenu(screen.getByText("map tile"), { clientX: 10, clientY: 10 });
    expect(screen.getByRole("menu")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(hostDialog()).toBeTruthy(); // dialog survived Escape #1

    await user.keyboard("{Escape}");
    expect(hostDialog()).toBeNull(); // Escape #2 closes the dialog
  });

  it("Menubar in a Dialog: Escape #1 closes only the open menu, Escape #2 the dialog", async () => {
    const user = userEvent.setup();
    render(
      <HostDialog>
        <Menubar menus={[{ label: "File", items: [{ label: "Save", onSelect: vi.fn() }] }]} />
      </HostDialog>
    );
    const file = screen.getByRole("menuitem", { name: "File" });
    file.focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Save" }));

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: "Save" })).toBeNull();
    expect(document.activeElement).toBe(file); // focus returned to the bar
    expect(hostDialog()).toBeTruthy(); // dialog survived Escape #1

    await user.keyboard("{Escape}");
    expect(hostDialog()).toBeNull();
  });

  it("DropdownMenu in a Dialog: Escape #1 closes only the menu, Escape #2 the dialog", async () => {
    const user = userEvent.setup();
    render(
      <HostDialog>
        <DropdownMenu trigger={<button>Actions</button>} items={items} />
      </HostDialog>
    );
    await user.click(screen.getByRole("button", { name: "Actions" }));
    expect(screen.getByRole("menu")).toBeTruthy();

    // Opening moves focus into the list (Popover focus-in, #1035); Escape
    // from inside must still close only the menu. The focus-OUTSIDE path
    // (document-level Escape) is covered in g4-combobox-command.test.tsx.
    expect(screen.getByRole("menu").contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(hostDialog()).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(hostDialog()).toBeNull();
  });

  it("DropdownMenu in a Dialog with focus inside the list: Escape closes only the menu", async () => {
    const user = userEvent.setup();
    render(
      <HostDialog>
        <DropdownMenu trigger={<button>Actions</button>} items={items} />
      </HostDialog>
    );
    await user.click(screen.getByRole("button", { name: "Actions" }));
    screen.getByRole("menuitem", { name: "Inspect" }).focus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(hostDialog()).toBeTruthy();
  });
});

/* ─────────── 2. Roving tab stop validity (Menubar + MenuList) ─────────── */

describe("Menubar roving stop with disabled menus (finding 2)", () => {
  it("is tab-reachable when menus[0] is disabled — the stop starts on the first ENABLED menu", async () => {
    const user = userEvent.setup();
    render(
      <Menubar
        menus={[
          { label: "Locked", items: [{ label: "Nope", onSelect: vi.fn() }], disabled: true },
          { label: "File", items: [{ label: "Save", onSelect: vi.fn() }] },
        ]}
      />
    );
    const locked = screen.getByRole("menuitem", { name: "Locked" });
    const file = screen.getByRole("menuitem", { name: "File" });
    expect(locked.getAttribute("tabindex")).toBe("-1");
    expect(file.getAttribute("tabindex")).toBe("0");

    await user.tab();
    expect(document.activeElement).toBe(file);
  });

  it("keeps a valid roving stop when the focused menu becomes disabled via props", () => {
    const menus = (fileDisabled: boolean) => [
      { label: "File", items: [{ label: "Save", onSelect: vi.fn() }], disabled: fileDisabled },
      { label: "Help", items: [{ label: "About", onSelect: vi.fn() }] },
    ];
    const { rerender } = render(<Menubar menus={menus(false)} />);
    expect(screen.getByRole("menuitem", { name: "File" }).getAttribute("tabindex")).toBe("0");

    rerender(<Menubar menus={menus(true)} />);
    expect(screen.getByRole("menuitem", { name: "File" }).getAttribute("tabindex")).toBe("-1");
    expect(screen.getByRole("menuitem", { name: "Help" }).getAttribute("tabindex")).toBe("0");
  });
});

describe("MenuList roving stop when items change (finding 2, latent)", () => {
  it("moves the stop to the next enabled item when the current one is disabled via props", () => {
    const items = (inspectDisabled: boolean): DropdownMenuItem[] => [
      { label: "Inspect", onSelect: vi.fn(), disabled: inspectDisabled },
      { label: "Delete", onSelect: vi.fn() },
    ];
    const { rerender } = render(
      <ContextMenu items={items(false)}>
        <div>map tile</div>
      </ContextMenu>
    );
    fireEvent.contextMenu(screen.getByText("map tile"), { clientX: 10, clientY: 10 });
    expect(screen.getByRole("menuitem", { name: "Inspect" }).getAttribute("tabindex")).toBe("0");

    rerender(
      <ContextMenu items={items(true)}>
        <div>map tile</div>
      </ContextMenu>
    );
    expect(screen.getByRole("menuitem", { name: "Inspect" }).getAttribute("tabindex")).toBe("-1");
    expect(screen.getByRole("menuitem", { name: "Delete" }).getAttribute("tabindex")).toBe("0");
  });
});

/* ─────────────── 3. Stacked AlertDialogs — trap stack ─────────────────── */

function StackedDialogs() {
  const [first, setFirst] = React.useState(true);
  const [second, setSecond] = React.useState(false);
  return (
    <>
      <AlertDialog
        open={first}
        onOpenChange={setFirst}
        title="First"
        confirmLabel="Confirm A"
        cancelLabel="Cancel A"
      >
        <button onClick={() => setSecond(true)}>Open second</button>
      </AlertDialog>
      <AlertDialog
        open={second}
        onOpenChange={setSecond}
        title="Second"
        confirmLabel="Confirm B"
        cancelLabel="Cancel B"
      />
    </>
  );
}

describe("Stacked AlertDialog focus traps (finding 3)", () => {
  it("only the TOPMOST trap owns Tab: forward Tab reaches the top dialog's confirm and wraps", async () => {
    const user = userEvent.setup();
    render(<StackedDialogs />);
    await user.click(screen.getByRole("button", { name: "Open second" }));

    const cancelB = screen.getByRole("button", { name: "Cancel B" });
    const confirmB = screen.getByRole("button", { name: "Confirm B" });
    expect(document.activeElement).toBe(cancelB);

    // Reviewer probe: with both traps live, forward Tab never reached
    // Confirm B — the lower trap yanked focus back.
    await user.tab();
    expect(document.activeElement).toBe(confirmB);
    await user.tab();
    expect(document.activeElement).toBe(cancelB); // wraps within the TOP dialog only
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(confirmB);
  });

  it("closing the top dialog restores focus into the lower dialog and resumes its trap", async () => {
    const user = userEvent.setup();
    render(<StackedDialogs />);
    const opener = screen.getByRole("button", { name: "Open second" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Cancel B" }));

    // Focus restored to the element focused before the top dialog opened.
    expect(screen.queryByRole("alertdialog", { name: "Second" })).toBeNull();
    expect(document.activeElement).toBe(opener);

    // Lower trap resumed: Tab cycles the FIRST dialog's elements.
    const cancelA = screen.getByRole("button", { name: "Cancel A" });
    const confirmA = screen.getByRole("button", { name: "Confirm A" });
    await user.tab();
    expect(document.activeElement).toBe(cancelA);
    await user.tab();
    expect(document.activeElement).toBe(confirmA);
    await user.tab();
    expect(document.activeElement).toBe(opener); // wraps within the lower dialog
  });
});

/* ──────────────── 4. Toast update() duration semantics ────────────────── */

function ToastUpdateHarness({
  create,
  patch,
}: {
  create: Parameters<ReturnType<typeof useToast>["toast"]>[0];
  patch: Parameters<ReturnType<typeof useToast>["update"]>[1];
}) {
  function Trigger() {
    const { toast, update } = useToast();
    const idRef = React.useRef<string>("");
    return (
      <>
        <button onClick={() => (idRef.current = toast(create))}>Create</button>
        <button onClick={() => update(idRef.current, patch)}>Patch</button>
      </>
    );
  }
  return (
    <ToastProvider duration={1000}>
      <Trigger />
      <Toaster />
    </ToastProvider>
  );
}

describe("Toast update() duration semantics (finding 4)", () => {
  it("a variant-only patch never clobbers an explicit duration", async () => {
    vi.useFakeTimers();
    render(
      <ToastUpdateHarness
        create={{ title: "LONG JOB", duration: 60_000 }}
        patch={{ variant: "warning" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    fireEvent.click(screen.getByRole("button", { name: "Patch" }));

    // Reviewer probe: the 60s toast died at ~1.1s (variant default).
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(screen.getByText("LONG JOB")).toBeTruthy();

    // …but it still honors its own explicit duration.
    await act(async () => {
      vi.advanceTimersByTime(56_000);
    });
    expect(screen.queryByText("LONG JOB")).toBeNull();
  });

  it("loading → success without an explicit duration still picks up the timed default", async () => {
    vi.useFakeTimers();
    render(
      <ToastUpdateHarness
        create={{ title: "WORKING", variant: "loading" }}
        patch={{ title: "DONE", variant: "success" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByText("WORKING")).toBeTruthy(); // loading persists

    fireEvent.click(screen.getByRole("button", { name: "Patch" }));
    expect(screen.getByText("DONE")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(1_100);
    });
    expect(screen.queryByText("DONE")).toBeNull(); // provider default applied
  });

  it("a patch with an explicit duration wins and becomes sticky across later variant patches", async () => {
    vi.useFakeTimers();
    function Trigger() {
      const { toast, update } = useToast();
      const idRef = React.useRef<string>("");
      return (
        <>
          <button onClick={() => (idRef.current = toast({ title: "T", variant: "loading" }))}>
            Create
          </button>
          <button onClick={() => update(idRef.current, { variant: "success", duration: 30_000 })}>
            Patch A
          </button>
          <button onClick={() => update(idRef.current, { variant: "error" })}>Patch B</button>
        </>
      );
    }
    render(
      <ToastProvider duration={1000}>
        <Trigger />
        <Toaster />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    fireEvent.click(screen.getByRole("button", { name: "Patch A" }));
    fireEvent.click(screen.getByRole("button", { name: "Patch B" }));
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(screen.getByText("T")).toBeTruthy(); // explicit 30s survived Patch B
  });
});

/* ───────────────── 5. Tab-out closes menus (APG) ──────────────────────── */

describe("Tab-out closes menus (finding 5)", () => {
  const items: DropdownMenuItem[] = [
    { label: "Inspect", onSelect: vi.fn() },
    { label: "Delete", onSelect: vi.fn() },
  ];

  it("Tab from an open ContextMenu closes it", async () => {
    const user = userEvent.setup();
    render(
      <>
        <ContextMenu items={items}>
          <div>map tile</div>
        </ContextMenu>
        <button>after</button>
      </>
    );
    fireEvent.contextMenu(screen.getByText("map tile"), { clientX: 10, clientY: 10 });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Inspect" }));

    await user.tab();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Tab from an open Menubar menu closes it and moves on", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Menubar menus={[{ label: "File", items: [{ label: "Save", onSelect: vi.fn() }] }]} />
        <button>after</button>
      </>
    );
    screen.getByRole("menuitem", { name: "File" }).focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Save" }));

    await user.tab();
    expect(screen.queryByRole("menuitem", { name: "Save" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "after" }));
  });

  it("Tab out of an open DropdownMenu list closes it", async () => {
    const user = userEvent.setup();
    render(
      <>
        <DropdownMenu trigger={<button>Actions</button>} items={items} />
        <button>after</button>
      </>
    );
    await user.click(screen.getByRole("button", { name: "Actions" }));
    screen.getByRole("menuitem", { name: "Inspect" }).focus();

    // Roving tabindex: the list is ONE tab stop, so a single Tab leaves it.
    await user.tab();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "after" }));
  });
});

/* ──────── 7. SegmentClock composes consumer onKeyDown with a11y ───────── */

describe("SegmentClock onKeyDown composition (finding 7)", () => {
  it("a consumer onKeyDown does not disable Enter/Space activation — both handlers run", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    render(
      <SegmentClock label="Ritual" filled={2} total={6} onClick={onClick} onKeyDown={onKeyDown} />
    );
    const control = screen.getByRole("button", { name: "Ritual: 2 of 6 segments filled" });
    control.focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(onKeyDown).toHaveBeenCalledTimes(2);
  });

  it("still forwards onKeyDown when the clock is a plain graphic (no onClick)", () => {
    const onKeyDown = vi.fn();
    render(<SegmentClock label="Ritual" filled={2} total={6} onKeyDown={onKeyDown} />);
    fireEvent.keyDown(screen.getByRole("img", { name: "Ritual: 2 of 6 segments filled" }), {
      key: "x",
    });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });
});
