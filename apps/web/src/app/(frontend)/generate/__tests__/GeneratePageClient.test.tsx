/**
 * Smoke tests for /generate after the AppShell + AppBar migration.
 *
 * Verifies the new chrome wires correctly:
 *   - Breadcrumb chain Home → Worlds → Generate with right semantics
 *   - The forge form renders (no isGenerating gate)
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/generate",
}));

// useWorldGenProgress opens a websocket. Stub it to a quiescent state
// so the tests render the idle ("not generating") form. Shape mirrors
// the real hook's return value (see useEventBus.ts:260) — the page
// reads `progress.phase`, `progress.message`, etc.
vi.mock("@/hooks/useEventBus", () => ({
  useWorldGenProgress: () => ({
    progress: {
      phase: "idle",
      message: "",
      progress: 0,
      worldId: null,
      error: null,
    },
    isConnected: false,
    connectionState: "disconnected",
  }),
}));

beforeEach(() => {
  if (typeof window !== "undefined" && !window.matchMedia) {
    window.matchMedia = (() =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;
  }
  // Seed an LLM connection so `<ConfigSetupGate requires="llm">`
  // lets the page render through to the chrome these tests assert
  // on. The gate keeps the page unmounted until at least one
  // connection is present.
  if (typeof window !== "undefined") {
    window.localStorage.setItem(
      "rpg-mcp-settings",
      JSON.stringify({
        llm: {
          connections: [
            {
              id: "test",
              name: "Test",
              kind: "openai",
              baseUrl: "http://localhost",
              apiKey: "test",
              models: [],
            },
          ],
          assignment: { tiers: {}, roles: {} },
        },
      })
    );
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (typeof window !== "undefined") {
    window.localStorage.removeItem("rpg-mcp-settings");
  }
});

describe("GeneratePageClient — AppShell + AppBar migration", () => {
  it("renders the Home → Worlds → Generate breadcrumb chain with correct semantics", async () => {
    const { default: GeneratePageClient } = await import("../GeneratePageClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <GeneratePageClient />
      </SettingsProviders>
    );

    // Multiple breadcrumb instances (mobile + desktop variants both
    // visible in jsdom) — pick the first.
    const nav = screen.getAllByRole("navigation", { name: /breadcrumb/i })[0];

    const home = within(nav).getByRole("link", { name: /home/i });
    expect(home).toHaveAttribute("href", "/");

    const worlds = within(nav).getByRole("link", { name: /worlds/i });
    expect(worlds).toHaveAttribute("href", "/worlds");

    const current = within(nav).getByText("Generate");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.tagName).not.toBe("A");
  });

  it("renders the forge title in the body", async () => {
    const { default: GeneratePageClient } = await import("../GeneratePageClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <GeneratePageClient />
      </SettingsProviders>
    );

    // Title appears in the body — not in the AppBar (which only carries
    // the breadcrumb on this page).
    expect(screen.getAllByText(/Create a New World/i).length).toBeGreaterThan(0);
  });

  it("keeps all style choices and quick ideas available in the compact form", async () => {
    const { default: GeneratePageClient } = await import("../GeneratePageClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <GeneratePageClient />
      </SettingsProviders>
    );
    // GameViewport mounts both mobile and desktop chrome; jsdom has no layout.
    const main = within(screen.getAllByRole("main")[0]);
    for (const [label, choice] of [
      ["Lethality", "brutal"],
      ["Magic", "rare"],
      ["Technology", "futuristic"],
      ["Supernatural", "pervasive"],
    ]) {
      const option = within(main.getByRole("group", { name: label })).getByRole("button", {
        name: choice,
      });
      fireEvent.click(option);
      expect(option).toHaveAttribute("aria-pressed", "true");
    }
    const large = main.getByRole("button", { name: "large" });
    fireEvent.click(large);
    expect(large).toHaveAttribute("aria-pressed", "true");
    expect(main.getByText("6 classes, 10 locations, 15 monsters")).toBeVisible();
    // Animation/layout visibility is covered in check-forge-layout.mjs.
    expect(main.getByRole("button", { name: "Post-Apocalypse" })).toBeEnabled();
    expect(main.getByRole("button", { name: "Space Station" })).toBeEnabled();
    expect(main.getByRole("button", { name: /Generate World/ })).toBeDisabled();
    fireEvent.change(main.getByRole("textbox"), { target: { value: "A floating city" } });
    expect(main.getByRole("button", { name: /Generate World/ })).toBeEnabled();
  });
});
