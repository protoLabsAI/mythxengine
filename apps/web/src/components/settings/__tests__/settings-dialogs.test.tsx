/**
 * Settings dialogs on GlyphKit `Dialog` / `AlertDialog` (#998).
 *
 * Pins the behaviour the PixelDialog → Dialog migration must keep:
 *   - ExitConfirmDialog is an alertdialog: Cancel takes initial focus,
 *     Escape cancels, an overlay click does nothing, Exit confirms.
 *   - ConfigSetupGate centres via Dialog (no translate or hex shadow) and
 *     swallows Escape without dismissing (a forced choice).
 *   - SettingsOverlay + AddConnectionModal: the nested Add Connection
 *     dialog owns Escape exclusively — it closes, Settings stays, and
 *     focus returns to the "+ Add Connection" trigger.
 *
 * @vitest-environment jsdom
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { LLMConnectionsSettings } from "@/contexts/SettingsContext";
import { ExitConfirmDialog } from "../ExitConfirmDialog";
import { ConfigSetupGate } from "../ConfigSetupGate";
import { SettingsOverlay } from "../SettingsOverlay";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const openSettings = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/new-game",
  useRouter: () => router,
}));

vi.mock("@/hooks/use-config-ready", () => ({
  useConfigReady: () => ({ llmReady: false, imagegenReady: false }),
}));

vi.mock("../SettingsHotkeyProvider", () => ({
  useSettingsHotkey: () => ({ openSettings, closeSettings: () => {}, isOpen: false }),
}));

// The real provider hits /api/config/* on mount; the overlay only needs
// the connections slice.
vi.mock("@/contexts/SettingsContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SettingsContext")>(
    "@/contexts/SettingsContext"
  );
  const llm: LLMConnectionsSettings = actual.defaultLLMSettings;
  const value = { llm, setConnections: () => {}, setAssignment: () => {} };
  return { ...actual, useLLMConnectionsSettings: () => value };
});

function pressEscape(target: Element = document.activeElement ?? document.body): void {
  fireEvent.keyDown(target, { key: "Escape" });
}

beforeEach(() => {
  router.push.mockReset();
  router.back.mockReset();
  openSettings.mockReset();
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
});

describe("ExitConfirmDialog", () => {
  it("renders a GlyphKit alertdialog with Cancel focused", async () => {
    render(<ExitConfirmDialog open onCancel={() => {}} onConfirm={() => {}} />);

    const dialog = screen.getByRole("alertdialog", { name: "Exit Game?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(
      "Your progress is saved. You can resume from the home page."
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
  });

  it("Escape cancels; Exit confirms", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ExitConfirmDialog open onCancel={onCancel} onConfirm={onConfirm} />);

    pressEscape();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ignores overlay clicks", () => {
    const onCancel = vi.fn();
    render(<ExitConfirmDialog open onCancel={onCancel} onConfirm={() => {}} />);
    const overlay = screen.getByRole("alertdialog").previousElementSibling;
    expect(overlay).not.toBeNull();

    fireEvent.click(overlay as Element);

    expect(onCancel).not.toHaveBeenCalled();
  });

  it("renders nothing when closed", () => {
    render(<ExitConfirmDialog open={false} onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("ConfigSetupGate", () => {
  it("centres via Dialog — no consumer translate or hex shadow", () => {
    render(
      <ConfigSetupGate requires="llm">
        <p>page</p>
      </ConfigSetupGate>
    );

    const dialog = screen.getByRole("dialog", { name: "Connect a language model" });
    expect(dialog.getAttribute("style") ?? "").not.toMatch(/translate/);
    expect(dialog.className).not.toMatch(/#000/);
    expect(dialog.className).toMatch(/inset-0/);
    expect(dialog.className).toMatch(/border-\[var\(--primary\)\]/);
    expect(screen.queryByText("page")).toBeNull();
  });

  it("swallows Escape and overlay clicks — the user must choose", () => {
    render(
      <ConfigSetupGate requires="llm">
        <p>page</p>
      </ConfigSetupGate>
    );
    const dialog = screen.getByRole("dialog", { name: "Connect a language model" });

    pressEscape();
    fireEvent.click(dialog.previousElementSibling as Element);

    expect(screen.getByRole("dialog", { name: "Connect a language model" })).toBeInTheDocument();
    expect(router.back).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("Open settings deep-links into the required tab", () => {
    render(
      <ConfigSetupGate requires="imagegen">
        <p>page</p>
      </ConfigSetupGate>
    );

    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));

    expect(openSettings).toHaveBeenCalledWith("imagegen");
  });
});

describe("SettingsOverlay + AddConnectionModal", () => {
  it("nested Add Connection owns Escape: it closes, Settings stays, focus returns", async () => {
    const onClose = vi.fn();
    render(<SettingsOverlay open onClose={onClose} initialTab="connections" />);
    const settings = screen.getByRole("dialog", { name: "Settings" });

    const trigger = screen.getByRole("button", { name: /Add Connection/i });
    trigger.focus();
    fireEvent.click(trigger);
    const addDialog = screen.getByRole("dialog", { name: "Add connection" });
    await waitFor(() => expect(addDialog.contains(document.activeElement)).toBe(true));
    expect(document.querySelectorAll('[aria-modal="true"]')).toHaveLength(2);

    pressEscape();

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Add connection" })).toBeNull()
    );
    expect(settings).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(trigger).toHaveFocus());

    // With the nested layer gone, Escape now reaches Settings.
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Settings ignores overlay clicks", () => {
    const onClose = vi.fn();
    render(<SettingsOverlay open onClose={onClose} />);
    const settings = screen.getByRole("dialog", { name: "Settings" });

    fireEvent.click(settings.previousElementSibling as Element);

    expect(onClose).not.toHaveBeenCalled();
  });
});
