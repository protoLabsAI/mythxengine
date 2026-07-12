// @vitest-environment jsdom
/**
 * Interaction/behavior tests for the G2 components — overlays, disclosure,
 * feedback — plus the G3 review follow-ups (SegmentClock control semantics,
 * TypewriterText onDone re-fire). Runs in jsdom; SSR markup lives in
 * g2-static-render.test.tsx.
 *
 * user-event note: named `userEvent` export + v14 `setup()` per the
 * NodeNext interop pattern established in g1-behavior.test.tsx.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import * as React from "react";
import { AlertDialog } from "../components/AlertDialog.js";
import { ToastProvider, Toaster, useToast, type ToastOptions } from "../components/Toast.js";
import { Collapsible } from "../components/Collapsible.js";
import { Accordion } from "../components/Accordion.js";
import { ContextMenu } from "../components/ContextMenu.js";
import { Menubar } from "../components/Menubar.js";
import { Breadcrumb } from "../components/Breadcrumb.js";
import { Pagination } from "../components/Pagination.js";
import { SegmentClock } from "../components/SegmentClock.js";
import { TypewriterText } from "../components/TypewriterText.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/* ────────────────────────────── AlertDialog ───────────────────────────── */

function AlertDialogHarness({
  onConfirm,
  onCancel,
  closeOnOverlayClick,
  closeOnEscape,
  danger,
}: {
  onConfirm?: () => void;
  onCancel?: () => void;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  danger?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div>
      <button onClick={() => setOpen(true)}>Open</button>
      <AlertDialog
        open={open}
        onOpenChange={setOpen}
        title="Abandon quest?"
        description="Progress will be lost."
        confirmLabel="Abandon"
        onConfirm={onConfirm}
        onCancel={onCancel}
        closeOnOverlayClick={closeOnOverlayClick}
        closeOnEscape={closeOnEscape}
        danger={danger}
      />
    </div>
  );
}

describe("AlertDialog behavior", () => {
  it("traps focus: initial focus on cancel, Tab wraps within the dialog", async () => {
    const user = userEvent.setup();
    render(<AlertDialogHarness />);
    await user.click(screen.getByRole("button", { name: "Open" }));

    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Abandon" });
    expect(document.activeElement).toBe(cancel);

    await user.tab();
    expect(document.activeElement).toBe(confirm);
    // wraps back to the first focusable instead of escaping the dialog
    await user.tab();
    expect(document.activeElement).toBe(cancel);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(confirm);
  });

  it("returns focus to the previously focused element on close", async () => {
    const user = userEvent.setup();
    render(<AlertDialogHarness />);
    const opener = screen.getByRole("button", { name: "Open" });
    await user.click(opener);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("confirm fires onConfirm then closes; cancel fires onCancel", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<AlertDialogHarness onConfirm={onConfirm} onCancel={onCancel} />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("button", { name: "Abandon" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Escape cancels by default and can be disabled", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const { unmount } = render(<AlertDialogHarness onCancel={onCancel} />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    unmount();

    render(<AlertDialogHarness closeOnEscape={false} />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("overlay click is inert by default, dismisses when opted in", async () => {
    const user = userEvent.setup();
    const { container, unmount } = render(<AlertDialogHarness />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    const overlay = container.querySelector<HTMLElement>('div[style*="position: fixed"]');
    expect(overlay).toBeTruthy();
    fireEvent.click(overlay as HTMLElement);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    unmount();

    const second = render(<AlertDialogHarness closeOnOverlayClick />);
    await user.click(screen.getByRole("button", { name: "Open" }));
    const overlay2 = second.container.querySelector<HTMLElement>('div[style*="position: fixed"]');
    fireEvent.click(overlay2 as HTMLElement);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

/* ─────────────────────────────── Toast queue ──────────────────────────── */

function ToastHarness({
  maxVisible,
  duration,
  toasts,
}: {
  maxVisible?: number;
  duration?: number;
  toasts: ToastOptions[];
}) {
  function Trigger() {
    const { toast } = useToast();
    return <button onClick={() => toasts.forEach((t) => toast(t))}>Fire</button>;
  }
  return (
    <ToastProvider maxVisible={maxVisible} duration={duration}>
      <Trigger />
      <Toaster />
    </ToastProvider>
  );
}

describe("Toast queue behavior", () => {
  it("caps visible toasts at maxVisible and promotes FIFO as toasts dismiss", async () => {
    vi.useFakeTimers();
    render(
      <ToastHarness
        maxVisible={2}
        duration={1000}
        toasts={[{ title: "FIRST" }, { title: "SECOND" }, { title: "THIRD" }]}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Fire" }));

    expect(screen.getByText("FIRST")).toBeTruthy();
    expect(screen.getByText("SECOND")).toBeTruthy();
    expect(screen.queryByText("THIRD")).toBeNull();

    // FIRST and SECOND (mounted together) expire → THIRD promotes (FIFO)
    // with a fresh countdown: its timer only starts once visible.
    await act(async () => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByText("FIRST")).toBeNull();
    expect(screen.queryByText("SECOND")).toBeNull();
    expect(screen.getByText("THIRD")).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByText("THIRD")).toBeNull();
  });

  it("pause-on-hover freezes the countdown and resumes on leave", async () => {
    vi.useFakeTimers();
    render(<ToastHarness duration={1000} toasts={[{ title: "HOVER ME" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Fire" }));

    const region = screen.getByRole("region", { name: "Notifications" });
    fireEvent.mouseEnter(region);
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText("HOVER ME")).toBeTruthy();

    fireEvent.mouseLeave(region);
    await act(async () => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByText("HOVER ME")).toBeNull();
  });

  it("loading toasts persist; update() flips them to a timed variant", async () => {
    vi.useFakeTimers();

    function Harness() {
      const { toast, update } = useToast();
      const idRef = React.useRef<string>("");
      return (
        <>
          <button onClick={() => (idRef.current = toast({ title: "SAVING", variant: "loading" }))}>
            Start
          </button>
          <button onClick={() => update(idRef.current, { title: "SAVED", variant: "success" })}>
            Finish
          </button>
        </>
      );
    }
    render(
      <ToastProvider duration={1000}>
        <Harness />
        <Toaster />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("SAVING")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(screen.getByText("SAVED")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByText("SAVED")).toBeNull();
  });

  it("action button runs the handler and dismisses; onDismiss fires once", async () => {
    vi.useFakeTimers();
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ToastHarness toasts={[{ title: "UPDATE", actionLabel: "APPLY", onAction, onDismiss }]} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Fire" }));
    fireEvent.click(screen.getByRole("button", { name: "APPLY" }));
    expect(onAction).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(screen.queryByText("UPDATE")).toBeNull();
  });

  it("useToast throws outside a provider", () => {
    function Naked() {
      useToast();
      return null;
    }
    expect(() => render(<Naked />)).toThrow(/within a <ToastProvider>/);
  });
});

/* ─────────────────────────── Collapsible / Accordion ──────────────────── */

describe("Collapsible behavior", () => {
  it("toggles aria-expanded and reports through onOpenChange", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Collapsible trigger="Quest log" onOpenChange={onOpenChange}>
        3 quests
      </Collapsible>
    );
    const trigger = screen.getByRole("button", { name: /Quest log/ });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await user.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("stays controlled when `open` is provided", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Collapsible trigger="Quest log" open={false} onOpenChange={onOpenChange}>
        3 quests
      </Collapsible>
    );
    const trigger = screen.getByRole("button", { name: /Quest log/ });
    await user.click(trigger);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("Accordion behavior", () => {
  const items = [
    { value: "gear", trigger: "Gear", content: "swords" },
    { value: "spells", trigger: "Spells", content: "fireball" },
    { value: "notes", trigger: "Notes", content: "beware" },
  ];

  it("single mode keeps one section open; clicking again collapses", async () => {
    const user = userEvent.setup();
    render(<Accordion items={items} />);
    const gear = screen.getByRole("button", { name: /Gear/ });
    const spells = screen.getByRole("button", { name: /Spells/ });

    await user.click(gear);
    expect(gear.getAttribute("aria-expanded")).toBe("true");
    await user.click(spells);
    expect(spells.getAttribute("aria-expanded")).toBe("true");
    expect(gear.getAttribute("aria-expanded")).toBe("false");
    await user.click(spells);
    expect(spells.getAttribute("aria-expanded")).toBe("false");
  });

  it("multiple mode allows several open sections and reports values", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Accordion items={items} mode="multiple" onValueChange={onValueChange} />);
    await user.click(screen.getByRole("button", { name: /Gear/ }));
    await user.click(screen.getByRole("button", { name: /Spells/ }));
    expect(onValueChange).toHaveBeenLastCalledWith(["gear", "spells"]);
    expect(screen.getByRole("button", { name: /Gear/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /Spells/ }).getAttribute("aria-expanded")).toBe(
      "true"
    );
  });

  it("ArrowUp/ArrowDown move focus between headers with wrap; Home/End jump", async () => {
    const user = userEvent.setup();
    render(<Accordion items={items} />);
    const gear = screen.getByRole("button", { name: /Gear/ });
    const spells = screen.getByRole("button", { name: /Spells/ });
    const notes = screen.getByRole("button", { name: /Notes/ });

    gear.focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(spells);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(notes);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(gear); // wraps
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(notes); // wraps back
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(gear);
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(notes);
  });
});

/* ────────────────────────────── ContextMenu ───────────────────────────── */

describe("ContextMenu behavior", () => {
  const makeItems = (onSelect = vi.fn(), onDelete = vi.fn()) =>
    [
      { label: "Inspect", onSelect },
      { label: "Locked", onSelect: vi.fn(), disabled: true },
      { separator: true as const },
      { label: "Delete", onSelect: onDelete, danger: true },
    ] satisfies React.ComponentProps<typeof ContextMenu>["items"];

  it("opens on right-click at the pointer position and selects items", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ContextMenu items={makeItems(onSelect)}>
        <div>map tile</div>
      </ContextMenu>
    );
    fireEvent.contextMenu(screen.getByText("map tile"), { clientX: 40, clientY: 60 });
    const menu = screen.getByRole("menu");
    expect(menu).toBeTruthy();
    await user.click(screen.getByRole("menuitem", { name: "Inspect" }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("clamps the menu position into the viewport", () => {
    render(
      <ContextMenu items={makeItems()}>
        <div>map tile</div>
      </ContextMenu>
    );
    fireEvent.contextMenu(screen.getByText("map tile"), {
      clientX: window.innerWidth + 500,
      clientY: window.innerHeight + 500,
    });
    const surface = screen.getByRole("menu").parentElement as HTMLElement;
    const left = parseFloat(surface.style.left);
    const top = parseFloat(surface.style.top);
    expect(left).toBeLessThanOrEqual(window.innerWidth - 4);
    expect(top).toBeLessThanOrEqual(window.innerHeight - 4);
    expect(left).toBeGreaterThanOrEqual(4);
    expect(top).toBeGreaterThanOrEqual(4);
  });

  it("arrow keys rove focus skipping disabled items; Escape closes", async () => {
    const user = userEvent.setup();
    render(
      <ContextMenu items={makeItems()}>
        <div>map tile</div>
      </ContextMenu>
    );
    fireEvent.contextMenu(screen.getByText("map tile"), { clientX: 10, clientY: 10 });
    const inspect = screen.getByRole("menuitem", { name: "Inspect" });
    const del = screen.getByRole("menuitem", { name: "Delete" });
    expect(document.activeElement).toBe(inspect); // autoFocus first enabled

    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(del); // skipped the disabled item
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(inspect); // wraps
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(del);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on outside mousedown; keyboard opens via Shift+F10", async () => {
    render(
      <ContextMenu items={makeItems()}>
        <button>tile button</button>
      </ContextMenu>
    );
    fireEvent.contextMenu(screen.getByText("tile button"), { clientX: 10, clientY: 10 });
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();

    const target = screen.getByRole("button", { name: "tile button" });
    target.focus();
    fireEvent.keyDown(target, { key: "F10", shiftKey: true });
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("paints danger items with the error token", () => {
    render(
      <ContextMenu items={makeItems()}>
        <div>map tile</div>
      </ContextMenu>
    );
    fireEvent.contextMenu(screen.getByText("map tile"), { clientX: 10, clientY: 10 });
    expect(screen.getByRole("menuitem", { name: "Delete" }).className).toContain(
      "text-[var(--error)]"
    );
  });
});

/* ──────────────────────────────── Menubar ─────────────────────────────── */

describe("Menubar behavior", () => {
  const menus = [
    { label: "File", items: [{ label: "Save", onSelect: vi.fn() }] },
    { label: "Party", items: [{ label: "Rest", onSelect: vi.fn() }] },
    { label: "Help", items: [{ label: "About", onSelect: vi.fn() }] },
  ];

  it("ArrowLeft/ArrowRight move focus across the bar with wrap", async () => {
    const user = userEvent.setup();
    render(<Menubar menus={menus} />);
    const [file, party, help] = screen.getAllByRole("menuitem");
    file.focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(party);
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(help);
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(file); // wraps
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(help); // wraps back
  });

  it("Enter/ArrowDown open the menu and focus its first item; Escape returns to the bar", async () => {
    const user = userEvent.setup();
    render(<Menubar menus={menus} />);
    const file = screen.getAllByRole("menuitem")[0];
    file.focus();
    await user.keyboard("{ArrowDown}");
    const save = screen.getByRole("menuitem", { name: "Save" });
    expect(document.activeElement).toBe(save);
    expect(file.getAttribute("aria-expanded")).toBe("true");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: "Save" })).toBeNull();
    expect(document.activeElement).toBe(file);
  });

  it("ArrowRight inside an open menu moves to the adjacent menu (open, first item focused)", async () => {
    const user = userEvent.setup();
    render(<Menubar menus={menus} />);
    const file = screen.getAllByRole("menuitem")[0];
    file.focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Save" }));

    await user.keyboard("{ArrowRight}");
    const rest = screen.getByRole("menuitem", { name: "Rest" });
    expect(document.activeElement).toBe(rest);
    expect(screen.queryByRole("menuitem", { name: "Save" })).toBeNull();
  });

  it("selecting an item closes the menu and returns focus to the bar", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Menubar menus={[{ label: "File", items: [{ label: "Save", onSelect }] }]} />);
    const file = screen.getByRole("menuitem", { name: "File" });
    await user.click(file);
    await user.click(screen.getByRole("menuitem", { name: "Save" }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menuitem", { name: "Save" })).toBeNull();
    expect(document.activeElement).toBe(file);
  });
});

/* ─────────────────────────── Breadcrumb / Pagination ──────────────────── */

describe("Breadcrumb behavior", () => {
  it("the … expander reveals the collapsed middle", async () => {
    const user = userEvent.setup();
    render(
      <Breadcrumb
        maxItems={3}
        items={[
          { label: "Worlds", href: "/w" },
          { label: "Doomed Seas", href: "/w/ds" },
          { label: "Act II", href: "/a/2" },
          { label: "The Blazing Sun" },
        ]}
      />
    );
    expect(screen.queryByText("Doomed Seas")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show all breadcrumbs" }));
    expect(screen.getByText("Doomed Seas")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show all breadcrumbs" })).toBeNull();
  });
});

describe("Pagination behavior", () => {
  it("page buttons and prev/next report through onPageChange", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<Pagination page={4} count={12} onPageChange={onPageChange} />);
    await user.click(screen.getByRole("button", { name: "Go to page 5" }));
    expect(onPageChange).toHaveBeenLastCalledWith(5);
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(3);
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(5);
  });

  it("clicking the current page is a no-op", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<Pagination page={4} count={12} onPageChange={onPageChange} />);
    await user.click(screen.getByRole("button", { name: "Go to page 4" }));
    expect(onPageChange).not.toHaveBeenCalled();
  });
});

/* ─────────────────────── G3 follow-ups (behavior side) ────────────────── */

describe("SegmentClock control semantics (G3 follow-up)", () => {
  it("with onClick: role=button, focusable, Enter and Space activate", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<SegmentClock label="Ritual" filled={2} total={6} onClick={onClick} />);
    const control = screen.getByRole("button", { name: "Ritual: 2 of 6 segments filled" });
    control.focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
    await user.click(control);
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("without onClick: a labelled graphic, not a control", () => {
    render(<SegmentClock label="Ritual" filled={2} total={6} />);
    expect(screen.getByRole("img", { name: "Ritual: 2 of 6 segments filled" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("TypewriterText onDone re-fire (G3 follow-up)", () => {
  it("re-fires onDone for a new reveal of an identical text", async () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { rerender } = render(<TypewriterText text="HELLO" enabled={false} onDone={onDone} />);
    await act(async () => {
      vi.runOnlyPendingTimers();
    });
    expect(onDone).toHaveBeenCalledTimes(1);

    // Restart the reveal with the SAME text (enabled toggle = new session).
    rerender(<TypewriterText text="HELLO" enabled onDone={onDone} />);
    rerender(<TypewriterText text="HELLO" enabled={false} onDone={onDone} />);
    await act(async () => {
      vi.runOnlyPendingTimers();
    });
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it("does not double-fire within a single reveal", async () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { rerender } = render(
      <TypewriterText text="HELLO SAILOR" charsPerTick={6} onDone={onDone} />
    );
    await act(async () => {
      vi.advanceTimersByTime(24 * 4);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    // extra renders without a new session must not re-fire
    rerender(<TypewriterText text="HELLO SAILOR" charsPerTick={6} onDone={onDone} />);
    await act(async () => {
      vi.advanceTimersByTime(24 * 4);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
