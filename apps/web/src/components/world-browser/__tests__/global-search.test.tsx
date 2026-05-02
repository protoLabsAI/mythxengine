/**
 * Global-search smoke tests for WorldBrowser.
 *
 * Tests the cross-type search toggle:
 *   - Off by default
 *   - Toggling on triggers fetches for every entity type
 *   - Results render grouped by type with counts
 *   - Clicking a result jumps into that type's chapter + selects it
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WorldBrowser } from "../WorldBrowser";

const ARCHETYPE = {
  id: "warrior",
  name: "Warrior",
  tagline: "A hardened fighter",
  description: "Strong and tough.",
  starting: { abilities: { STR: 2, AGI: 0, WIT: 0, CON: 1 }, hp: 10, maxHp: 10 },
  startingItems: [],
  features: [],
  playstyle: "Frontline.",
  background: "Veteran.",
  flavor: "Battle-scarred.",
};

const NPC = {
  id: "captain-ravens",
  name: "Captain Ravens",
  description: "The harbor captain — a war veteran.",
  personality: "Gruff.",
  motivation: "Save the docks.",
  attitude: "neutral",
  dialogueHints: [],
  narrativeRole: "ally",
};

interface FetchCall {
  url: string;
  method: string;
}

function setupFetch(handler: (call: FetchCall) => Response | Promise<Response>) {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = typeof url === "string" ? url : url.toString();
      const method = init?.method ?? "GET";
      calls.push({ url: u, method });
      return handler({ url: u, method });
    })
  );
  return { calls };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("WorldBrowser global search", () => {
  it("toggles on, fetches all types, and shows grouped results matching the query", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("type=archetypes")) {
        return jsonResponse({ entities: { warrior: ARCHETYPE }, count: 1 });
      }
      if (method === "GET" && url.includes("type=npcs")) {
        return jsonResponse({ entities: { "captain-ravens": NPC }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // Initially: only the active type loads.
    await screen.findAllByText(/Warrior/i);

    // Flip global search on.
    fireEvent.click(screen.getByRole("button", { name: /Search all types/i }));

    // All 10 entity-type fetches should fire.
    await waitFor(() => {
      const typeFetches = calls.filter(
        (c) => c.method === "GET" && /\/entities\?type=/.test(c.url)
      );
      // 1 from initial active-type load + 10 from the global prefetch.
      expect(typeFetches.length).toBeGreaterThanOrEqual(11);
    });

    // Type a query that matches the NPC by content even though active
    // type is "archetypes". The cross-type result group should render.
    const searchInput = screen.getByPlaceholderText(/Search all types/i) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "harbor" } });

    await waitFor(() => {
      // The grouped-results header includes the result count
      expect(screen.getByText(/All-types results/i)).toBeInTheDocument();
      // The NPC name appears under the NPCs group
      expect(screen.getAllByText(/Captain Ravens/i).length).toBeGreaterThan(0);
    });
  });

  it("clicking a global result jumps to that type's chapter and selects the entity", async () => {
    setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("type=archetypes")) {
        return jsonResponse({ entities: { warrior: ARCHETYPE }, count: 1 });
      }
      if (method === "GET" && url.includes("type=npcs")) {
        return jsonResponse({ entities: { "captain-ravens": NPC }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    const { container } = render(<WorldBrowser worldId="world-1" worldName="Test" />);
    await screen.findAllByText(/Warrior/i);

    fireEvent.click(screen.getByRole("button", { name: /Search all types/i }));

    const searchInput = screen.getByPlaceholderText(/Search all types/i) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "captain" } });

    // Find the result button under the global-results group and click it.
    const resultButtons = await screen.findAllByText(/Captain Ravens/i);
    fireEvent.click(resultButtons[0]);

    // After navigation: NPCPage renders. NPC description is wrapped in
    // SourcebookPage.DropCap which splits the first character into a
    // separate element; use container.textContent for the prose match.
    // Wait long enough for: requestNavigation → setActiveType →
    // useEffect → fetchEntities (mocked) → setEntities → re-render.
    await waitFor(
      () => {
        expect(container.textContent).toMatch(/harbor captain/i);
      },
      { timeout: 3000 }
    );
  });
});
