/**
 * License modals on GlyphKit `Dialog` (#998).
 *
 * Pins the behaviour the PixelDialog → Dialog migration must keep:
 *   - LicenseActivationModal: the token textarea takes initial focus,
 *     Escape and an overlay click dismiss, focus returns to the opener,
 *     and the surface is centred by Dialog (no consumer translate).
 *   - UpsellModal: a labelled modal dialog; Escape and an overlay click
 *     dismiss.
 *
 * @vitest-environment jsdom
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { LicenseError } from "@mythxengine/license-kit";
import { activateLicense } from "@/hooks/useLicense";
import { LicenseActivationModal } from "../LicenseActivationModal";
import { UpsellModal } from "../UpsellModal";

vi.mock("@/hooks/useLicense", () => ({
  activateLicense: vi.fn(),
  useLicense: () => ({ isPaid: false }),
}));

beforeEach(() => {
  // GlyphKit's useReducedMotion reads matchMedia, which jsdom lacks.
  if (!window.matchMedia) {
    vi.stubGlobal(
      "matchMedia",
      (): MediaQueryList =>
        ({
          matches: false,
          media: "",
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    );
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(activateLicense).mockReset();
});

function overlayOf(dialog: HTMLElement): Element {
  const overlay = dialog.previousElementSibling;
  if (!overlay) throw new Error("dialog overlay not rendered");
  return overlay;
}

function ActivationHarness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open activation
      </button>
      <LicenseActivationModal
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      />
    </>
  );
}

describe("LicenseActivationModal on GlyphKit Dialog", () => {
  it("renders a labelled modal dialog centred by Dialog, with no translate classes", () => {
    render(<LicenseActivationModal open onClose={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Activate license" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.className).toContain("m-auto");
    expect(dialog.className).not.toMatch(/translate/);
    expect(screen.getByRole("heading", { name: /activate license/i })).toBeInTheDocument();
  });

  it("focuses the token textarea on open and returns focus to the opener on close", async () => {
    const onClose = vi.fn();
    render(<ActivationHarness onClose={onClose} />);
    const opener = screen.getByRole("button", { name: "Open activation" });
    opener.focus();
    fireEvent.click(opener);

    await waitFor(() => {
      expect(screen.getByLabelText("License token")).toHaveFocus();
    });

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(opener).toHaveFocus();
  });

  it("dismisses on an overlay click", () => {
    const onClose = vi.fn();
    render(<LicenseActivationModal open onClose={onClose} />);
    fireEvent.click(overlayOf(screen.getByRole("dialog")));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("LicenseActivationModal submit outcomes (#1209)", () => {
  function activate() {
    fireEvent.change(screen.getByLabelText("License token"), { target: { value: "tok" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate" }));
  }

  it("shows a plain Error's message", async () => {
    vi.mocked(activateLicense).mockRejectedValue(new Error("boom"));
    render(<LicenseActivationModal open onClose={() => {}} />);
    activate();
    expect(await screen.findByText("boom")).toBeInTheDocument();
  });

  it("falls back to 'Activation failed.' for a non-Error throw", async () => {
    vi.mocked(activateLicense).mockRejectedValue("nope");
    render(<LicenseActivationModal open onClose={() => {}} />);
    activate();
    expect(await screen.findByText("Activation failed.")).toBeInTheDocument();
  });

  it("keeps the success state when onActivated throws", async () => {
    vi.mocked(activateLicense).mockResolvedValue({
      tier: "lifetime",
      id: "lic-1",
      updatesUntil: "2027-01-01",
      expired: false,
      payload: null,
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const onActivated = vi.fn(() => {
      throw new Error("parent broke");
    });
    render(<LicenseActivationModal open onClose={() => {}} onActivated={onActivated} />);
    activate();
    expect(await screen.findByText(/Activated/)).toBeInTheDocument();
    expect(onActivated).toHaveBeenCalledWith({ licenseId: "lic-1", updatesUntil: "2027-01-01" });
    expect(screen.queryByText("parent broke")).not.toBeInTheDocument();
    expect(screen.queryByText("Activation failed.")).not.toBeInTheDocument();
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("does not call onActivated when activation fails", async () => {
    vi.mocked(activateLicense).mockRejectedValue(new LicenseError("BAD_SIGNATURE", "bad"));
    const onActivated = vi.fn();
    render(<LicenseActivationModal open onClose={() => {}} onActivated={onActivated} />);
    activate();
    expect(await screen.findByText(/Error · BAD_SIGNATURE/)).toBeInTheDocument();
    expect(onActivated).not.toHaveBeenCalled();
  });
});

describe("UpsellModal on GlyphKit Dialog", () => {
  it("renders the gate tile in a labelled modal dialog", () => {
    render(<UpsellModal open onClose={() => {}} gate="generate_new_world" />);
    const dialog = screen.getByRole("dialog", { name: "Upgrade required" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.querySelector('[data-gate="generate_new_world"]')).not.toBeNull();
  });

  it("dismisses on Escape and on an overlay click", () => {
    const onClose = vi.fn();
    render(<UpsellModal open onClose={onClose} gate="generate_new_world" />);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(overlayOf(screen.getByRole("dialog")));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
