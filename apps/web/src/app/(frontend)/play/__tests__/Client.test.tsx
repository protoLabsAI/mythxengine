/**
 * Smoke tests for /play — the Continue (save-file) screen.
 *
 * The route was the March multiplayer lobby; handoffs/036 (WS-A) turned
 * it into the save-file screen, so the breadcrumb reads "Continue".
 *
 * Verifies the chrome wires correctly:
 *   - Breadcrumb chain Home → Continue with right semantics
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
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
  // Sessions API returns empty list — keeps the page in its default
  // empty-state without hammering the test harness with cards.
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ sessions: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
    )
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Continue screen — chrome", () => {
  it("renders the Home → Continue breadcrumb chain", async () => {
    const { PlayClient } = await import("../Client");
    render(<PlayClient />);

    const nav = screen.getAllByRole("navigation", { name: /breadcrumb/i })[0];

    const home = within(nav).getByRole("link", { name: /home/i });
    expect(home).toHaveAttribute("href", "/");

    const current = within(nav).getByText("Continue");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.tagName).not.toBe("A");
  });
});
