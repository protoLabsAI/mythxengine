/**
 * Smoke tests for /solo/new after the AppShell + AppBar migration.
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
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("NewSoloClient — AppShell + AppBar migration", () => {
  it(
    "renders the Home → Play → New Solo Adventure breadcrumb chain",
    { timeout: 15000 },
    async () => {
      const { default: NewSoloClient } = await import("../NewSoloClient");
      render(<NewSoloClient />);

      const nav = screen.getAllByRole("navigation", { name: /breadcrumb/i })[0];

      const home = within(nav).getByRole("link", { name: /home/i });
      expect(home).toHaveAttribute("href", "/");

      const play = within(nav).getByRole("link", { name: /play/i });
      expect(play).toHaveAttribute("href", "/play");

      const current = within(nav).getByText(/new solo adventure/i);
      expect(current).toHaveAttribute("aria-current", "page");
      expect(current.tagName).not.toBe("A");
    }
  );

  it("renders wizard progress and step-1 body in the workspace", { timeout: 15000 }, async () => {
    const { default: NewSoloClient } = await import("../NewSoloClient");
    render(<NewSoloClient />);

    expect(screen.getAllByTestId("wizard-progress").length).toBeGreaterThan(0);
    // Step 1 (world selection) is the initial state.
    expect(screen.getAllByTestId("step-world-selection").length).toBeGreaterThan(0);
  });
});
