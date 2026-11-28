// @vitest-environment jsdom
/**
 * Popover behavior — outside-click dismissal and the accessible name on
 * its `role="dialog"` surface (#1035).
 *
 * user-event note: named `userEvent` export + per-test `setup()`, per the
 * NodeNext typing note in g1-behavior.test.tsx.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import * as React from "react";
import { Popover } from "../components/Popover.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Harness({
  onOpenChange,
  closeOnOutsideClick,
}: {
  onOpenChange?: (open: boolean) => void;
  closeOnOutsideClick?: boolean;
}) {
  const [open, setOpen] = React.useState(true);
  return (
    <div>
      <button type="button">outside</button>
      <Popover
        open={open}
        onOpenChange={(next) => {
          onOpenChange?.(next);
          setOpen(next);
        }}
        closeOnOutsideClick={closeOnOutsideClick}
        trigger={<button type="button">filters</button>}
        aria-label="Filters"
      >
        <button type="button">inside</button>
      </Popover>
    </div>
  );
}

describe("Popover — outside click", () => {
  it("closes when clicking outside the popover", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    expect(screen.getByRole("dialog", { name: "Filters" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "outside" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays open when clicking inside the popover", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole("button", { name: "inside" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Filters" })).toBeTruthy();
  });

  it("stays open on outside click when closeOnOutsideClick is false", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} closeOnOutsideClick={false} />);

    await user.click(screen.getByRole("button", { name: "outside" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Filters" })).toBeTruthy();
  });
});

describe("Popover — accessible name", () => {
  it("names the dialog from aria-label", () => {
    render(
      <Popover open onOpenChange={() => {}} trigger={<button>t</button>} aria-label="Quick edit">
        body
      </Popover>
    );
    const dialog = screen.getByRole("dialog", { name: "Quick edit" });
    expect(dialog.getAttribute("aria-label")).toBe("Quick edit");
    expect(dialog.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("names the dialog from aria-labelledby", () => {
    render(
      <Popover open onOpenChange={() => {}} trigger={<button>t</button>} aria-labelledby="pop-title">
        <h2 id="pop-title">Genre filter</h2>
      </Popover>
    );
    const dialog = screen.getByRole("dialog", { name: "Genre filter" });
    expect(dialog.getAttribute("aria-labelledby")).toBe("pop-title");
    expect(dialog.hasAttribute("aria-label")).toBe(false);
  });

  it("requires exactly one of aria-label or aria-labelledby at the type level", () => {
    // Type-only assertions: `tsc --noEmit` covers src/__tests__, so each
    // line below fails the typecheck if the prop union stops requiring a name.
    const unnamed = (
      // @ts-expect-error — neither aria-label nor aria-labelledby
      <Popover open={false} onOpenChange={() => {}} trigger={<button>t</button>}>
        body
      </Popover>
    );
    const both = (
      // @ts-expect-error — aria-label and aria-labelledby are mutually exclusive
      <Popover
        open={false}
        onOpenChange={() => {}}
        trigger={<button>t</button>}
        aria-label="a"
        aria-labelledby="b"
      >
        body
      </Popover>
    );
    expect(unnamed).toBeTruthy();
    expect(both).toBeTruthy();
  });
});

describe("Popover — focus management (non-modal)", () => {
  function ClosedHarness({ children }: { children?: React.ReactNode }) {
    const [open, setOpen] = React.useState(false);
    return (
      <div>
        <button type="button">outside</button>
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger={<button type="button">filters</button>}
          aria-label="Filters"
        >
          {children ?? (
            <>
              <button type="button">first</button>
              <button type="button" onClick={() => setOpen(false)}>
                apply
              </button>
            </>
          )}
        </Popover>
      </div>
    );
  }

  it("moves focus to the first focusable element on open", async () => {
    const user = userEvent.setup();
    render(<ClosedHarness />);
    await user.click(screen.getByRole("button", { name: "filters" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "first" }));
  });

  it("focuses the surface itself when the content has nothing focusable", async () => {
    const user = userEvent.setup();
    render(<ClosedHarness>plain text</ClosedHarness>);
    await user.click(screen.getByRole("button", { name: "filters" }));
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Filters" }));
  });

  it("returns focus to the trigger when closed from inside", async () => {
    const user = userEvent.setup();
    render(<ClosedHarness />);
    const trigger = screen.getByRole("button", { name: "filters" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "apply" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("returns focus to the trigger when closed with Escape", async () => {
    const user = userEvent.setup();
    render(<ClosedHarness />);
    const trigger = screen.getByRole("button", { name: "filters" });
    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("does not trap Tab, and leaves focus where an outside click put it", async () => {
    const user = userEvent.setup();
    render(<ClosedHarness />);
    await user.click(screen.getByRole("button", { name: "filters" }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "apply" }));
    await user.tab();
    // Non-modal: Tab leaves the popover instead of wrapping to "first".
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "first" }));

    const outside = screen.getByRole("button", { name: "outside" });
    await user.click(outside);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(outside);
  });
});

describe("Popover — document listeners and onOpenChange (#1139)", () => {
  function popoverListenerCalls(spy: { mock: { calls: unknown[][] } }) {
    return spy.mock.calls.filter(([type]) => type === "mousedown" || type === "keydown").length;
  }

  function renderOpen(onOpenChange: (open: boolean) => void) {
    return (
      <div>
        <button type="button">outside</button>
        <Popover
          open
          onOpenChange={(next) => onOpenChange(next)}
          trigger={<button type="button">filters</button>}
          aria-label="Filters"
        >
          <button type="button">inside</button>
        </Popover>
      </div>
    );
  }

  it("does not re-subscribe on re-render with a new inline onOpenChange, and calls the latest one", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const first = vi.fn();
    const { rerender } = render(renderOpen(first));
    const initial = popoverListenerCalls(addSpy);
    expect(initial).toBe(2);

    const handlers = [vi.fn(), vi.fn(), vi.fn()];
    for (const handler of handlers) rerender(renderOpen(handler));
    expect(popoverListenerCalls(addSpy)).toBe(initial);

    const latest = handlers[handlers.length - 1]!;
    fireEvent.mouseDown(screen.getByRole("button", { name: "outside" }));
    expect(latest).toHaveBeenCalledWith(false);

    // Escape with focus outside the popover goes through the document listener.
    const outside = screen.getByRole("button", { name: "outside" });
    outside.focus();
    fireEvent.keyDown(outside, { key: "Escape" });
    expect(latest).toHaveBeenCalledTimes(2);
    expect(latest).toHaveBeenLastCalledWith(false);

    expect(first).not.toHaveBeenCalled();
    for (const stale of handlers.slice(0, -1)) expect(stale).not.toHaveBeenCalled();
  });
});
