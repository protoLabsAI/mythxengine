/**
 * SettingsOverlay local-state buffering (#1328 part 1).
 *
 * A live display preview hands the overlay a new `settings` object while it
 * is open. That must not reset the buffered edits on the other tabs; only
 * opening the overlay (open false → true) resets local state from the prop.
 *
 * @vitest-environment jsdom
 */

import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { LLMConnectionsSettings } from "@/contexts/SettingsContext";
import { SettingsOverlay, defaultSettings, type SettingsState } from "../SettingsOverlay";
import type { AudioSettings } from "../tabs/AudioTab";

// Tab panels render only when active, and the Audio tab is not in the
// sidebar yet — render every panel so the audio buffer is reachable.
vi.mock("@mythxengine/glyphkit", async () => {
  const actual =
    await vi.importActual<typeof import("@mythxengine/glyphkit")>("@mythxengine/glyphkit");
  return {
    ...actual,
    PixelTabPanel: ({ id, children }: { id: string; children: React.ReactNode }) => (
      <div data-testid={`panel-${id}`}>{children}</div>
    ),
  };
});

// A minimal audio tab: shows the buffered volume and edits it on click.
vi.mock("../tabs/AudioTab", async () => {
  const actual = await vi.importActual<typeof import("../tabs/AudioTab")>("../tabs/AudioTab");
  return {
    ...actual,
    AudioTab: ({
      settings,
      onChange,
    }: {
      settings: AudioSettings;
      onChange: (s: AudioSettings) => void;
    }) => (
      <button type="button" onClick={() => onChange({ ...settings, masterVolume: 13 })}>
        {`master-volume:${settings.masterVolume}`}
      </button>
    ),
  };
});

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
});

function withDisplay(base: SettingsState, scanlinesEnabled: boolean): SettingsState {
  return { ...base, display: { ...base.display, scanlinesEnabled } };
}

const baseSettings: SettingsState = {
  ...defaultSettings,
  audio: { ...defaultSettings.audio, masterVolume: 50 },
};

describe("SettingsOverlay local state", () => {
  it("keeps an unsaved audio edit when a display preview changes the settings prop", () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <SettingsOverlay open onClose={() => {}} settings={baseSettings} onSave={onSave} />
    );

    fireEvent.click(screen.getByRole("button", { name: "master-volume:50" }));
    expect(screen.getByRole("button", { name: "master-volume:13" })).toBeInTheDocument();

    // A display preview gives the parent a new settings object.
    const previewed = withDisplay(baseSettings, !baseSettings.display.scanlinesEnabled);
    rerender(<SettingsOverlay open onClose={() => {}} settings={previewed} onSave={onSave} />);

    expect(screen.getByRole("button", { name: "master-volume:13" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].audio.masterVolume).toBe(13);
  });

  it("resets local state from the current settings prop when closed and reopened", () => {
    const { rerender } = render(
      <SettingsOverlay open onClose={() => {}} settings={baseSettings} />
    );

    fireEvent.click(screen.getByRole("button", { name: "master-volume:50" }));
    expect(screen.getByRole("button", { name: "master-volume:13" })).toBeInTheDocument();

    rerender(<SettingsOverlay open={false} onClose={() => {}} settings={baseSettings} />);

    const current: SettingsState = {
      ...baseSettings,
      audio: { ...baseSettings.audio, masterVolume: 77 },
    };
    rerender(<SettingsOverlay open={false} onClose={() => {}} settings={current} />);
    rerender(<SettingsOverlay open onClose={() => {}} settings={current} />);

    expect(screen.getByRole("button", { name: "master-volume:77" })).toBeInTheDocument();
  });

  it("follows a settings prop change to the unbuffered llm slice while open", () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <SettingsOverlay open onClose={() => {}} settings={baseSettings} onSave={onSave} />
    );

    fireEvent.click(screen.getByRole("button", { name: "master-volume:50" }));

    // The Connections tab writes the llm slice to the context directly.
    const llm: LLMConnectionsSettings = { ...baseSettings.llm, connections: [] };
    rerender(
      <SettingsOverlay
        open
        onClose={() => {}}
        settings={{ ...baseSettings, llm }}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[0][0].llm).toBe(llm);
    expect(onSave.mock.calls[0][0].audio.masterVolume).toBe(13);
  });

  it("resets the local buffer to the defaults and calls onResetDefaults once", () => {
    const onResetDefaults = vi.fn();
    const onSave = vi.fn();
    render(
      <SettingsOverlay
        open
        onClose={() => {}}
        settings={baseSettings}
        onSave={onSave}
        onResetDefaults={onResetDefaults}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "master-volume:50" }));
    expect(screen.getByRole("button", { name: "master-volume:13" })).toBeInTheDocument();

    // The Session tab asks for a confirming second click.
    fireEvent.click(screen.getByRole("button", { name: /Reset Defaults/ }));
    expect(onResetDefaults).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Confirm Reset/ }));

    expect(onResetDefaults).toHaveBeenCalledTimes(1);
    const defaultVolume = defaultSettings.audio.masterVolume;
    expect(
      screen.getByRole("button", { name: `master-volume:${defaultVolume}` })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "master-volume:13" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[0][0].audio).toEqual(defaultSettings.audio);
  });
});
