// @vitest-environment jsdom
/**
 * Escape layering across stacked modal surfaces (#1015). Dialog and Drawer
 * share the focus-trap stack, so one Escape closes only the topmost modal;
 * the next Escape reaches the layer beneath.
 */

import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "../components/Dialog.js";
import { Drawer } from "../components/Drawer.js";
import { getTrapStackDepth } from "../components/focus-trap.js";

afterEach(cleanup);

function pressEscape() {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
}

describe("modal Escape stacking", () => {
  it("closes a Dialog stacked over a Drawer first, then the Drawer", () => {
    const onDrawerClose = vi.fn();
    const onDialogClose = vi.fn();

    function Harness() {
      const [drawerOpen, setDrawerOpen] = React.useState(true);
      const [dialogOpen, setDialogOpen] = React.useState(false);
      return (
        <Drawer
          open={drawerOpen}
          onClose={() => {
            onDrawerClose();
            setDrawerOpen(false);
          }}
          aria-label="Inventory"
        >
          <button type="button" onClick={() => setDialogOpen(true)}>
            Open confirm
          </button>
          <Dialog
            open={dialogOpen}
            onClose={() => {
              onDialogClose();
              setDialogOpen(false);
            }}
            aria-label="Confirm"
          >
            <button type="button">Dialog action</button>
          </Dialog>
        </Drawer>
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open confirm" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);

    pressEscape();
    expect(onDialogClose).toHaveBeenCalledTimes(1);
    expect(onDrawerClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Confirm" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Inventory" })).toBeTruthy();

    pressEscape();
    expect(onDrawerClose).toHaveBeenCalledTimes(1);
    expect(onDialogClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Inventory" })).toBeNull();
    expect(getTrapStackDepth()).toBe(0);
  });

  it("closes a Drawer stacked over a Dialog first, then the Dialog", () => {
    const onDialogClose = vi.fn();
    const onDrawerClose = vi.fn();

    function Harness() {
      const [dialogOpen, setDialogOpen] = React.useState(true);
      const [drawerOpen, setDrawerOpen] = React.useState(false);
      return (
        <Dialog
          open={dialogOpen}
          onClose={() => {
            onDialogClose();
            setDialogOpen(false);
          }}
          aria-label="Settings"
        >
          <button type="button" onClick={() => setDrawerOpen(true)}>
            Open tray
          </button>
          <Drawer
            open={drawerOpen}
            onClose={() => {
              onDrawerClose();
              setDrawerOpen(false);
            }}
            aria-label="Tray"
          >
            <button type="button">Tray action</button>
          </Drawer>
        </Dialog>
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open tray" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);

    pressEscape();
    expect(onDrawerClose).toHaveBeenCalledTimes(1);
    expect(onDialogClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();

    pressEscape();
    expect(onDialogClose).toHaveBeenCalledTimes(1);
    expect(onDrawerClose).toHaveBeenCalledTimes(1);
    expect(getTrapStackDepth()).toBe(0);
  });

  it("closes only the topmost of two stacked Drawers", () => {
    const onOuterClose = vi.fn();
    const onInnerClose = vi.fn();

    function Harness() {
      const [innerOpen, setInnerOpen] = React.useState(false);
      return (
        <Drawer open onClose={onOuterClose} side="left" aria-label="Outer">
          <button type="button" onClick={() => setInnerOpen(true)}>
            Open inner
          </button>
          <Drawer
            open={innerOpen}
            onClose={() => {
              onInnerClose();
              setInnerOpen(false);
            }}
            aria-label="Inner"
          >
            <button type="button">Inner action</button>
          </Drawer>
        </Drawer>
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open inner" }));
    pressEscape();
    expect(onInnerClose).toHaveBeenCalledTimes(1);
    expect(onOuterClose).not.toHaveBeenCalled();
  });

  it("closes a lone Dialog on Escape", () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} aria-label="Lone dialog">
        <button type="button">Ok</button>
      </Dialog>
    );
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes a lone Drawer on Escape", () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} aria-label="Lone drawer">
        <button type="button">Ok</button>
      </Drawer>
    );
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closeOnEscape={false} suppresses Escape on Dialog and Drawer", () => {
    const onDialogClose = vi.fn();
    const onDrawerClose = vi.fn();
    const { unmount } = render(
      <Dialog open onClose={onDialogClose} closeOnEscape={false} aria-label="Sticky dialog">
        <button type="button">Ok</button>
      </Dialog>
    );
    pressEscape();
    expect(onDialogClose).not.toHaveBeenCalled();
    unmount();

    render(
      <Drawer open onClose={onDrawerClose} closeOnEscape={false} aria-label="Sticky drawer">
        <button type="button">Ok</button>
      </Drawer>
    );
    pressEscape();
    expect(onDrawerClose).not.toHaveBeenCalled();
  });

  it("forwards the Drawer surface node to a consumer ref", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(
      <Drawer ref={ref} open aria-label="Ref drawer">
        <button type="button">Ok</button>
      </Drawer>
    );
    expect(ref.current).toBe(screen.getByRole("dialog", { name: "Ref drawer" }));
  });
});
