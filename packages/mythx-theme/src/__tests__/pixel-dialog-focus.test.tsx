// @vitest-environment jsdom
/**
 * PixelDialog interaction semantics. An overlaid PixelDialog advertises
 * aria-modal, so keyboard focus must stay inside it for the whole open
 * lifetime and return to the opener when it closes (#738).
 */

import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { PixelAlert, PixelDialog } from "../motion/components/PixelDialog.js";

afterEach(cleanup);

describe("PixelDialog focus management", () => {
  it("moves focus inside, contains Tab in both directions, and restores the opener", async () => {
    const user = userEvent.setup();

    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open dialog
          </button>
          <PixelDialog open={open} onClose={() => setOpen(false)} aria-label="Choose path">
            <button type="button">First</button>
            <button type="button" onClick={() => setOpen(false)}>
              Last
            </button>
            <span hidden>
              <button type="button">Hidden after last</button>
            </span>
            <button type="button" tabIndex={-1}>
              Programmatic action after last
            </button>
          </PixelDialog>
        </>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open dialog" });
    await user.click(opener);

    const first = screen.getByRole("button", { name: "First" });
    const last = screen.getByRole("button", { name: "Last" });
    expect(document.activeElement).toBe(first);

    await user.tab();
    expect(document.activeElement).toBe(last);
    await user.tab();
    expect(document.activeElement).toBe(first);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(last);

    await user.click(last);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Choose path" })).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("focuses the modal surface when it has no interactive children", () => {
    render(
      <PixelDialog open aria-label="Status">
        Loading…
      </PixelDialog>
    );

    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Status" }));
  });

  it("gives held Escape to one dialog layer and restores each opener", async () => {
    const user = userEvent.setup();

    function Harness() {
      const [parentOpen, setParentOpen] = React.useState(false);
      const [childOpen, setChildOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setParentOpen(true)}>
            Open settings
          </button>
          <PixelDialog open={parentOpen} onClose={() => setParentOpen(false)} aria-label="Settings">
            <button type="button" onClick={() => setChildOpen(true)}>
              Add connection
            </button>
            <PixelDialog
              open={childOpen}
              onClose={() => setChildOpen(false)}
              aria-label="Add connection"
            >
              <button type="button">Child action</button>
            </PixelDialog>
          </PixelDialog>
        </>
      );
    }

    render(<Harness />);
    const settingsOpener = screen.getByRole("button", { name: "Open settings" });
    await user.click(settingsOpener);
    const childOpener = screen.getByRole("button", { name: "Add connection" });
    await user.click(childOpener);
    expect(screen.getAllByRole("dialog")).toHaveLength(2);

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Add connection" })).toBeNull()
    );
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
    expect(document.activeElement).toBe(childOpener);

    // A physical held key sends repeat keydowns after React has removed the
    // child. The newly topmost parent must consume that repeat without close.
    fireEvent.keyDown(childOpener, { key: "Escape", repeat: true });
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
    expect(document.activeElement).toBe(childOpener);
    fireEvent.keyUp(childOpener, { key: "Escape" });

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull());
    expect(document.activeElement).toBe(settingsOpener);
  });

  it("does not move focus for an overlay-less PixelAlert", () => {
    render(
      <>
        <button type="button" autoFocus>
          Current action
        </button>
        <PixelAlert open>
          <button type="button">Alert action</button>
        </PixelAlert>
      </>
    );

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Current action" }));
  });
});
