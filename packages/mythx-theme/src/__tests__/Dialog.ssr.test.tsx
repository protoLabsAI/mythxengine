// @vitest-environment node
/**
 * Server rendering: Dialog, DialogTitle and Drawer write refs and register
 * the title in layout effects. Under React 18 a bare useLayoutEffect logs a
 * warning on the server, so they go through useIsomorphicLayoutEffect, which
 * is useEffect when there is no window.
 */

import * as React from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog, DialogBody, DialogClose, DialogHeader, DialogTitle } from "../components/Dialog.js";
import { Drawer, DrawerBody } from "../components/Drawer.js";
import { useIsomorphicLayoutEffect } from "../hooks/useIsomorphicLayoutEffect.js";

afterEach(() => {
  vi.restoreAllMocks();
});

function layoutEffectErrors(spy: ReturnType<typeof vi.spyOn>): unknown[][] {
  return spy.mock.calls.filter((args: unknown[]) =>
    args.some((arg) => typeof arg === "string" && arg.includes("useLayoutEffect"))
  );
}

describe("server rendering", () => {
  it("useIsomorphicLayoutEffect is useEffect without a window", () => {
    expect(typeof window).toBe("undefined");
    expect(useIsomorphicLayoutEffect).toBe(React.useEffect);
  });

  it("renders an open Dialog with no useLayoutEffect console.error", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const html = renderToString(
      <Dialog open onClose={() => {}}>
        <DialogHeader>
          <DialogTitle>Confirm action</DialogTitle>
          <DialogClose />
        </DialogHeader>
        <DialogBody>
          <button type="button">First</button>
        </DialogBody>
      </Dialog>
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Confirm action");
    expect(layoutEffectErrors(errorSpy)).toEqual([]);
  });

  it("renders an open Drawer with no useLayoutEffect console.error", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const html = renderToString(
      <Drawer open onClose={() => {}} aria-label="Inventory">
        <DrawerBody>
          <button type="button">First</button>
        </DrawerBody>
      </Drawer>
    );
    expect(html).toContain("Inventory");
    expect(layoutEffectErrors(errorSpy)).toEqual([]);
  });
});
