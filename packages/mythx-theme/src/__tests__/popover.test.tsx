// @vitest-environment jsdom
/**
 * Popover behavior — outside-click dismissal and the accessible name on
 * its `role="dialog"` surface (#1035).
 *
 * user-event note: named `userEvent` export + per-test `setup()`, per the
 * NodeNext typing note in g1-behavior.test.tsx.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import * as React from "react";
import { Popover } from "../components/Popover.js";

afterEach(() => cleanup());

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
