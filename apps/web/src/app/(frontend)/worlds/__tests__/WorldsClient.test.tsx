/**
 * Smoke tests for the /worlds page after the AppShell + AppBar
 * migration.
 *
 * Verifies the new chrome wires up correctly:
 *   - AppBar breadcrumbs render Home → Worlds with Home as a link and
 *     Worlds marked aria-current="page"
 *   - The "New Empty" action opens CreateWorldDialog
 *   - The "Generate" action renders as a link to /generate (only when
 *     the worldGen feature flag is on)
 *   - The grid renders the fetched worlds
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

/**
 * AppShell's GameViewport renders BOTH its mobile fallback and its
 * desktop aspect-box variant in the DOM (visibility is controlled by
 * Tailwind `lg:hidden`/`hidden lg:block` — jsdom doesn't apply real
 * CSS so both are visible to queries). Every interactive element
 * inside therefore appears twice. Helper picks the first instance,
 * which is functionally identical to the second.
 */
function firstBreadcrumb(): HTMLElement {
  return screen.getAllByRole("navigation", { name: /breadcrumb/i })[0];
}

// useRouter from next/navigation needs a stub for click-based navigation
// — none of these tests trigger router.push, but the hook still has to
// resolve.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

// CreateWorldDialog renders a portal that pulls in usePathname etc. —
// stub it down to a recognizable element so we can assert open/close
// without dragging the dialog's full surface area into the test.
vi.mock("@/components/world-library", async () => {
  const actual = await vi.importActual<typeof import("@/components/world-library")>(
    "@/components/world-library"
  );
  return {
    ...actual,
    CreateWorldDialog: ({ open }: { open: boolean }) =>
      open ? <div data-testid="create-world-dialog" /> : null,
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
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            worlds: [
              {
                id: "world-a",
                name: "Aetheris",
                description: "A floating archipelago of memory.",
                genre: "fantasy",
                tier: "community",
                sessionsCount: 3,
                author: "ari",
                tags: ["sky", "memory"],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    )
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("WorldsClient — AppShell + AppBar migration", () => {
  it(
    "renders the Home → Worlds breadcrumb chain with correct semantics",
    { timeout: 15000 },
    async () => {
      const { default: WorldsClient } = await import("../WorldsClient");
      render(<WorldsClient />);

      const nav = firstBreadcrumb();

      // Home is a link back to root.
      const home = within(nav).getByRole("link", { name: /home/i });
      expect(home).toHaveAttribute("href", "/");

      // "Worlds" is the current page — plain text with aria-current.
      const current = within(nav).getByText("Worlds");
      expect(current).toHaveAttribute("aria-current", "page");
      expect(current.tagName).not.toBe("A");
    }
  );

  it("renders 'New Empty' action and opens CreateWorldDialog when clicked", async () => {
    const { default: WorldsClient } = await import("../WorldsClient");
    render(<WorldsClient />);

    // Dialog starts closed.
    expect(screen.queryAllByTestId("create-world-dialog")).toHaveLength(0);

    fireEvent.click(screen.getAllByRole("button", { name: /new empty/i })[0]);

    // Dialog renders inside the AppShell which has both mobile and
    // desktop viewport variants; expect at least one instance.
    expect(screen.getAllByTestId("create-world-dialog").length).toBeGreaterThan(0);
  });

  it("renders the grid with fetched worlds after load", async () => {
    const { default: WorldsClient } = await import("../WorldsClient");
    render(<WorldsClient />);

    // Initially loading — appears in both mobile + desktop variants
    // so getAllByText, not getByText.
    expect(screen.getAllByText(/loading/i).length).toBeGreaterThan(0);

    // World card surfaces the fetched name.
    await waitFor(() => {
      expect(screen.getAllByText("Aetheris").length).toBeGreaterThan(0);
    });

    // Results count reflects the single result, "Loading..." replaced.
    expect(screen.getAllByText(/1 world found/i).length).toBeGreaterThan(0);
  });

  it("gates the Generate button to UpsellModal in demo mode", async () => {
    // No license activated → useLicense resolves to demo. The Generate
    // button should render as the "· Pro" pill and route to the upsell
    // modal on click rather than navigating to /generate.
    const { default: WorldsClient } = await import("../WorldsClient");
    render(<WorldsClient />);

    // The button label flips to include "Pro" in demo mode.
    const buttons = await screen.findAllByRole("button", {
      name: /generate world \(paid feature\)/i,
    });
    expect(buttons.length).toBeGreaterThan(0);

    // No /generate link in the AppBar — the gated path replaces it.
    expect(screen.queryAllByRole("link", { name: /^generate$/i })).toHaveLength(0);

    // Clicking opens the upsell — at minimum the gate's title text
    // appears in the document. Copy comes from GATE_COPY.generate_new_world.
    fireEvent.click(buttons[0]);
    await waitFor(() => {
      expect(screen.getAllByText(/world generation is paid/i).length).toBeGreaterThan(0);
    });
  });
});
