/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { HomeClient } from "../HomeClient";

const { featureFlags, navigate } = vi.hoisted(() => ({
  featureFlags: { worldGen: true, dev: false, chat: false, frameLoop: false },
  navigate: vi.fn(),
}));
// Keep the module's real exports and swap only the flag values. A bare
// `{ flags }` factory silently drops everything else the module exports,
// so it broke the moment HomeClient started importing sessionPlayHref.
vi.mock("@/lib/flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/flags")>()),
  flags: featureFlags,
}));
vi.mock("@/hooks/use-pixel-transition", () => ({ usePixelTransition: () => ({ navigate }) }));
vi.mock("@/components/settings/SettingsOverlay", () => ({ SettingsOverlay: () => null }));

beforeEach(() => {
  featureFlags.worldGen = true;
  navigate.mockClear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })
  );
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ sessions: [] }),
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("main-menu world authoring destinations", () => {
  it("offers the World Browser separately from Forge without developer mode", async () => {
    render(<HomeClient />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "IMAGE GEN" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "WORLD BROWSER" }));
    expect(navigate).toHaveBeenLastCalledWith("/worlds", { style: "wipe" });
    fireEvent.click(screen.getByRole("button", { name: "FORGE" }));
    expect(navigate).toHaveBeenLastCalledWith("/generate", { style: "wipe" });
  });

  it("keeps manual world building available when generation is disabled", async () => {
    featureFlags.worldGen = false;
    render(<HomeClient />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "FORGE" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "WORLD BROWSER" }));
    expect(navigate).toHaveBeenLastCalledWith("/worlds", { style: "wipe" });
  });

  it("opens the World Browser with arrow keys and Enter", async () => {
    render(<HomeClient />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    // No recent run: selection starts on NEW GAME and skips disabled CONTINUE.
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "WORLD BROWSER" })).toHaveFocus();
    fireEvent.keyDown(window, { key: "Enter" });
    expect(navigate).toHaveBeenCalledExactlyOnceWith("/worlds", { style: "wipe" });
  });
});
