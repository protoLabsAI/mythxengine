// @vitest-environment jsdom
/**
 * Drawer is a modal surface (#1123): it traps focus while open, exposes
 * role="dialog" + aria-modal="true", stays modal without its overlay,
 * restores focus on close, and closes on Escape unless opted out. The trap
 * and Escape both go through the shared `useFocusTrap` stack (#1015).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Drawer, DrawerBody, DrawerHeader, DrawerTitle } from "../components/Drawer.js";
import { getTrapStackDepth } from "../components/focus-trap.js";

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
