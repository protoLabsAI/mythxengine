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
import { render, screen, cleanup, within } from "@testing-library/react";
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
});
