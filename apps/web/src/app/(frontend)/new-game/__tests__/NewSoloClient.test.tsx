/**
 * Smoke tests for /new-game after the AppShell + AppBar migration.
 *
 * Verifies the new chrome wires correctly:
 *   - Breadcrumb chain Home → Play → New Solo Adventure with right
 *     semantics
 *   - Wizard progress + first-step content render in the body (kept
 *     in body, not chrome — they're flow-specific)
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/new-game",
}));

// The wizard's step bodies fetch worlds, schemas, etc. — stub them
// to skeletons so the tests stay focused on the chrome migration.
vi.mock("@/components/solo-wizard", async () => {
  const actual = await vi.importActual<typeof import("@/components/solo-wizard")>(
    "@/components/solo-wizard"
  );
  return {
    ...actual,
    WorldSelectionStep: () => <div data-testid="step-world-selection" />,
    ArchetypeSelectionStep: () => <div data-testid="step-archetype" />,
    CharacterCreationStep: () => <div data-testid="step-character" />,
    PartyConfigurationStep: () => <div data-testid="step-party" />,
    WizardProgress: () => <div data-testid="wizard-progress" />,
  };
});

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
  // Seed an LLM connection with every tier assigned so `<ConfigSetupGate requires="llm">`
  // lets the page render through to the chrome these tests assert
  // on. The gate keeps the page unmounted until every tier has a
  // model assigned on an enabled connection.
  if (typeof window !== "undefined") {
    window.localStorage.setItem(
      "rpg-mcp-settings",
      JSON.stringify({
        llm: {
          connections: [
            {
              id: "test",
              name: "Test",
              kind: "openai-compatible",
              baseUrl: "http://localhost",
              apiKey: "test",
              availableModels: ["test-model"],
              enabled: true,
            },
          ],
          assignment: {
            tiers: {
              fast: { connectionId: "test", modelId: "test-model" },
              smart: { connectionId: "test", modelId: "test-model" },
              creative: { connectionId: "test", modelId: "test-model" },
            },
            roles: {},
          },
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

describe("NewSoloClient — AppShell + AppBar migration", () => {
  it("renders the Home → Play → New Solo Adventure breadcrumb chain", async () => {
    const { default: NewSoloClient } = await import("../NewSoloClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <NewSoloClient />
      </SettingsProviders>
    );

    const nav = screen.getAllByRole("navigation", { name: /breadcrumb/i })[0];

    const home = within(nav).getByRole("link", { name: /home/i });
    expect(home).toHaveAttribute("href", "/");

    const play = within(nav).getByRole("link", { name: /play/i });
    expect(play).toHaveAttribute("href", "/play");

    const current = within(nav).getByText(/new solo adventure/i);
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.tagName).not.toBe("A");
  });

  it("renders wizard progress and step-1 body in the workspace", async () => {
    const { default: NewSoloClient } = await import("../NewSoloClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <NewSoloClient />
      </SettingsProviders>
    );

    expect(screen.getAllByTestId("wizard-progress").length).toBeGreaterThan(0);
    // Step 1 (world selection) is the initial state.
    expect(screen.getAllByTestId("step-world-selection").length).toBeGreaterThan(0);
  });

  it("footer nav uses GlyphKit Buttons: non-submitting, Back/Next disabled on step 1 (#998)", async () => {
    const { default: NewSoloClient } = await import("../NewSoloClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <NewSoloClient />
      </SettingsProviders>
    );

    const back = screen.getAllByRole("button", { name: /back/i })[0];
    const next = screen.getAllByRole("button", { name: /next/i })[0];
    expect(back).toHaveAttribute("type", "button");
    expect(next).toHaveAttribute("type", "button");
    // Step 1 has nowhere to go back to, and no world is chosen yet.
    expect(back).toBeDisabled();
    expect(next).toBeDisabled();
  });
});
