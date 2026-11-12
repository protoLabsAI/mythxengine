/**
 * SettingsHotkeyProvider — Escape as the "pause menu" shortcut (#694).
 *
 * On non-home pages Escape opens Settings, but never through an open
 * modal: that Escape belongs to the dialog. Each dialog family the app
 * ships is covered with the real component, because each wires Escape
 * differently:
 *   - CreateWorldDialog — hand-rolled `aria-modal` dialog, closes on a
 *     window keydown (the reported /worlds → New Empty → Escape bug)
 *   - PushOverlay — GlyphKit `Dialog` with `closeOnEscape={false}`, a
 *     forced choice that must swallow Escape entirely
 *   - EntityImageEditModal — GlyphKit `PixelDialog`, closed by its own
 *     window keydown listener
 *
 * @vitest-environment jsdom
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { CharacterSnapshot, FrameResolution, FrameStressCosts } from "@mythxengine/types";
import { SettingsHotkeyProvider } from "../SettingsHotkeyProvider";
import { CreateWorldDialog } from "@/components/world-library/CreateWorldDialog";
import { PushOverlay } from "@/components/frame/PushOverlay";
import { EntityImageEditModal } from "@/components/world-browser/EntityImageEditModal";

const nav = vi.hoisted(() => ({ pathname: "/worlds" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

// The provider only needs the settings snapshot + updaters; the real
// SettingsProvider would hit /api/config/* on mount.
vi.mock("@/contexts/SettingsContext", async () => {
  const { defaultSettings } = await vi.importActual<typeof import("@/contexts/SettingsContext")>(
    "@/contexts/SettingsContext"
  );
  const value = {
    settings: defaultSettings,
    updateSettings: () => {},
    updateDisplay: () => {},
    resetToDefaults: () => {},
  };
  return { useSettings: () => value };
});

// The overlay's tabs are irrelevant here — all that matters is whether
// the provider opened it.
vi.mock("../SettingsOverlay", () => ({
  SettingsOverlay: ({ open }: { open: boolean }) =>
    open ? <div data-testid="settings-overlay" /> : null,
}));

const settingsOverlay = () => screen.queryByTestId("settings-overlay");

function pressEscape(
  target: Element = document.activeElement ?? document.body,
  repeat = false
): void {
  fireEvent.keyDown(target, { key: "Escape", repeat });
}

/** /worlds in miniature: the "New Empty" action and its dialog. */
function WorldsPage() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        New Empty
      </button>
      <CreateWorldDialog open={open} onClose={() => setOpen(false)} onCreated={() => {}} />
    </>
  );
}

async function openCreateWorldDialog(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole("button", { name: "New Empty" }));
  const dialog = screen.getByRole("dialog", { name: "New World" });
  // The dialog focuses its name field in a microtask — Escape then comes
  // from inside the dialog, exactly as a user's keypress would.
  await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
  return dialog;
}

const resolution: FrameResolution = {
  tier: "failure",
  summary: "Marlowe failed at WIT (hard, controlled)",
  roll: { natural: 4, total: 8, margin: -2 },
  position: "controlled",
  effect: "great",
  gmMoves: [],
  clocksTicked: [],
  pushAvailable: true,
  actorId: "char-1",
};

const costs: FrameStressCosts = {
  push: 2,
  pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
  flashback: 2,
  resist: { min: 1, max: 3 },
  newTracker: { current: 0, max: 9 },
};

const actor: CharacterSnapshot = {
  id: "char-1",
  name: "Marlowe",
  hp: 7,
  maxHp: 7,
  conditions: [],
  isPlayer: true,
  stress: { current: 0, max: 9 },
};

beforeEach(() => {
  nav.pathname = "/worlds";
  // PixelDialog's useReducedMotion reads matchMedia, which jsdom lacks.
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

describe("SettingsHotkeyProvider — Escape opens Settings", () => {
  it("opens Settings on a non-home page when no dialog is open", () => {
    render(
      <SettingsHotkeyProvider>
        <WorldsPage />
      </SettingsHotkeyProvider>
    );

    pressEscape(document.body);

    expect(settingsOverlay()).toBeInTheDocument();
  });

  it("leaves the home page alone", () => {
    nav.pathname = "/";
    render(
      <SettingsHotkeyProvider>
        <WorldsPage />
      </SettingsHotkeyProvider>
    );

    pressEscape(document.body);

    expect(settingsOverlay()).toBeNull();
  });

  it("Escape closes CreateWorldDialog without also opening Settings (#694)", async () => {
    render(
      <SettingsHotkeyProvider>
        <WorldsPage />
      </SettingsHotkeyProvider>
    );
    await openCreateWorldDialog();

    pressEscape();

    expect(screen.queryByRole("dialog", { name: "New World" })).toBeNull();
    expect(settingsOverlay()).toBeNull();
  });

  it("opens Settings on the next Escape once the dialog has closed", async () => {
    render(
      <SettingsHotkeyProvider>
        <WorldsPage />
      </SettingsHotkeyProvider>
    );
    await openCreateWorldDialog();

    pressEscape();
    expect(settingsOverlay()).toBeNull();

    pressEscape(document.body);
    expect(settingsOverlay()).toBeInTheDocument();
  });

  it("does not reopen Settings for a held Escape after a dialog closes (#738)", async () => {
    render(
      <SettingsHotkeyProvider>
        <WorldsPage />
      </SettingsHotkeyProvider>
    );
    await openCreateWorldDialog();

    pressEscape();
    expect(screen.queryByRole("dialog", { name: "New World" })).toBeNull();

    pressEscape(document.body, true);
    expect(settingsOverlay()).toBeNull();
  });

  it("yields to a forced-choice GlyphKit Dialog that ignores Escape (PushOverlay)", () => {
    nav.pathname = "/frame/session-1";
    const onAccept = vi.fn();
    render(
      <SettingsHotkeyProvider>
        <PushOverlay
          resolution={resolution}
          actor={actor}
          costs={costs}
          onPush={vi.fn()}
          onAccept={onAccept}
        />
      </SettingsHotkeyProvider>
    );
    const dialog = screen.getByRole("dialog", { name: "Push yourself?" });

    pressEscape();

    expect(dialog).toBeInTheDocument();
    expect(onAccept).not.toHaveBeenCalled();
    expect(settingsOverlay()).toBeNull();
  });

  it("yields to a PixelDialog modal that closes on its own Escape (EntityImageEditModal)", async () => {
    nav.pathname = "/world/w1";
    const onClose = vi.fn();
    render(
      <SettingsHotkeyProvider>
        <EntityImageEditModal
          open
          onClose={onClose}
          worldId="w1"
          entityType="npcs"
          entityId="captain-ravens"
          entityName="Captain Ravens"
        />
      </SettingsHotkeyProvider>
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");

    pressEscape(document.body);

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(settingsOverlay()).toBeNull();
  });
});
