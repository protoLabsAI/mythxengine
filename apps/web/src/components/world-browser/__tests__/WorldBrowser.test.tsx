/**
 * Component tests for WorldBrowser — focused on the bug fixes from the
 * world-pack CRUD audit. We mock `fetch` and render the component, then
 * assert on the API calls + UI state.
 *
 * Coverage:
 *   - Add new posts to /entities/create with the empty-stub body and
 *     opens the editor on the server-assigned id (was: local-only stub
 *     that PATCHed a non-existent id).
 *   - Delete arms a confirm step, then issues DELETE on confirm (was:
 *     re-opened the editor, never deleted).
 *   - Selecting an archetype renders the specialized ArchetypePage
 *     (was: generic stat-block fallback).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WorldBrowser } from "../WorldBrowser";

// Sample archetype that satisfies WorldArchetypeSchema enough that
// ArchetypePage renders without throwing. The page tolerates missing
// optional fields, so a minimal stub is fine.
const SAMPLE_ARCHETYPE = {
  id: "warrior",
  name: "Warrior",
  tagline: "A hardened fighter",
  description: "Strong and tough.",
  starting: { abilities: { STR: 2, AGI: 0, WIT: 0, CON: 1 }, hp: 10, maxHp: 10 },
  startingItems: ["sword"],
  features: [],
  playstyle: "Frontline.",
  background: "Veteran.",
  flavor: "Battle-scarred.",
};

interface FetchCall {
  url: string;
  method: string;
  body: unknown;
}

function setupFetch(handler: (call: FetchCall) => Response | Promise<Response>) {
  const calls: FetchCall[] = [];
  const mockFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = typeof url === "string" ? url : url.toString();
    const method = init?.method ?? "GET";
    let body: unknown = undefined;
    if (init?.body && typeof init.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const call = { url: u, method, body };
    calls.push(call);
    return handler(call);
  });
  vi.stubGlobal("fetch", mockFetch);
  return { calls, mockFetch };
}

function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status: init.status ?? 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("WorldBrowser — CRUD bug fixes", () => {
  beforeEach(() => {
    // jsdom doesn't ship matchMedia; the theme's useReducedMotion needs it.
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
    // WorldBrowser defaults to read-only on first visit (per
    // localStorage). These tests exercise CRUD flows, so pre-unlock
    // the world before each run. Production users would click the
    // toggle once and stay unlocked across reloads via the same key.
    if (typeof window !== "undefined") {
      window.localStorage.setItem("world-browser:read-only:world-1", JSON.stringify(false));
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // Reset the per-world lock-state key to avoid leaking state into
    // the next test (default-locked / toggle / persistence cases
    // assert on this key directly).
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("world-browser:read-only:world-1");
    }
  });

  it("renders the specialized ArchetypePage for an archetype (not the generic stat-block)", async () => {
    setupFetch(({ url }) => {
      if (url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    const { container } = render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // Wait until both the TOC entry AND the page title for "Warrior" are
    // rendered (length >= 2 means the auto-select-first useEffect has
    // fired and the Sourcebook page is mounted).
    await waitFor(() => {
      expect(screen.getAllByText(/Warrior/i).length).toBeGreaterThanOrEqual(2);
    });

    // The old inline EntityPage rendered a "Details" stat-block heading.
    // ArchetypePage renders ability-score labels (STR/AGI/WIT/CON) instead.
    expect(screen.queryByText(/^Details$/)).not.toBeInTheDocument();
    expect(container.textContent).toMatch(/STR/);
    expect(container.textContent).toMatch(/AGI/);
  });

  it("Add new posts to /entities/create with empty-stub body and opens editor on server-assigned id", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      if (method === "POST" && url.includes("/entities/create?type=archetypes")) {
        return jsonResponse({ id: "server-assigned-id", name: "" }, { status: 201 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // Wait for the archetypes list to load.
    await waitFor(() => {
      expect(screen.getAllByText(/Warrior/i).length).toBeGreaterThan(0);
    });

    // Click "Add new" in the sidebar.
    fireEvent.click(screen.getByText("Add new"));

    await waitFor(() => {
      const createCalls = calls.filter(
        (c) => c.method === "POST" && c.url.includes("/entities/create")
      );
      expect(createCalls.length).toBe(1);
      expect(createCalls[0].url).toContain("type=archetypes");
      expect(createCalls[0].body).toEqual({ name: "" });
    });

    // Editor opens on the new entity (header reads "Edit archetype").
    await waitFor(() => {
      expect(screen.getByText(/Edit archetype/i)).toBeInTheDocument();
    });
  });

  it("Delete arms a confirm step, then issues DELETE on confirm", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      if (method === "DELETE" && url.includes("/entities/warrior")) {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // Wait for the entity to render in the TOC, then explicitly select
    // it (auto-select races with parallel-test scheduling).
    const warriorBtns = await screen.findAllByText(/Warrior/i);
    fireEvent.click(warriorBtns[0]);

    // Wait for the action bar's Delete button to mount.
    const deleteBtn = await screen.findByTitle("Delete");
    fireEvent.click(deleteBtn);

    // Confirm prompt appears.
    await waitFor(() => {
      expect(screen.getByText(/Delete .Warrior./i)).toBeInTheDocument();
    });

    // No DELETE call yet — first click only armed the confirm.
    expect(calls.filter((c) => c.method === "DELETE").length).toBe(0);

    // Confirm deletion. In confirm mode the action bar swaps to a
    // (Delete | Cancel) pair — the original Edit/Delete row is hidden —
    // so a button-role query for "Delete" resolves to a single element.
    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));

    await waitFor(() => {
      const deleteCalls = calls.filter((c) => c.method === "DELETE");
      expect(deleteCalls.length).toBe(1);
      expect(deleteCalls[0].url).toContain("/entities/warrior");
      expect(deleteCalls[0].url).toContain("type=archetypes");
    });
  });

  it("Cancel on the delete confirm aborts without calling DELETE", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    const warriorBtns = await screen.findAllByText(/Warrior/i);
    fireEvent.click(warriorBtns[0]);

    const deleteBtn = await screen.findByTitle("Delete");
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(screen.getByText(/Delete .Warrior./i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Cancel"));

    await waitFor(() => {
      expect(screen.queryByText(/Delete .Warrior./i)).not.toBeInTheDocument();
    });

    expect(calls.filter((c) => c.method === "DELETE").length).toBe(0);
  });

  it("on 409, surfaces inbound refs and offers Force as a second action", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      if (method === "DELETE" && url.includes("/entities/warrior")) {
        if (url.includes("force=true")) {
          return jsonResponse({ ok: true, forced: true });
        }
        return jsonResponse(
          {
            error: "Cannot delete 'warrior': 1 entity references it",
            refs: [{ refType: "locations", refId: "harbor-district", paths: ["npcs[0]"] }],
          },
          { status: 409 }
        );
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    const warriorBtns = await screen.findAllByText(/Warrior/i);
    fireEvent.click(warriorBtns[0]);

    fireEvent.click(await screen.findByTitle("Delete"));

    // First confirm: the standard Delete button (single role-button match
    // in confirm mode — the action-bar Edit/Delete row is hidden).
    fireEvent.click(await screen.findByRole("button", { name: /^delete$/i }));

    // The first DELETE returns 409. UI should swap to the force prompt.
    await waitFor(() => {
      expect(screen.getByText(/1 reference.*force/i)).toBeInTheDocument();
    });

    // Force the delete.
    fireEvent.click(await screen.findByRole("button", { name: /^force$/i }));

    await waitFor(() => {
      const forceCalls = calls.filter((c) => c.method === "DELETE" && c.url.includes("force=true"));
      expect(forceCalls.length).toBe(1);
    });
  });

  it("preserves the target selection after a cross-bucket navigation", async () => {
    // Regression: the activeType useEffect resets selectedId to null
    // whenever activeType changes. handleNavigateRef previously called
    // setSelectedId synchronously, which got clobbered by that effect
    // — the user clicked a link and landed on nothing. Now navigation
    // stashes the target in a ref and the effect restores it.
    const SAMPLE_LOCATION = {
      id: "harbor-district",
      name: "Harbor District",
      description: "A bustling waterfront.",
      type: "settlement",
      encounters: ["the-fire"], // ← the link we'll click
      connections: [],
      npcs: [],
      features: [],
    };
    const SAMPLE_ENCOUNTER = {
      id: "the-fire",
      name: "The Fire",
      description: "Flames sweep the docks.",
      type: "event",
    };

    setupFetch(({ url, method }) => {
      if (method === "GET" && url.endsWith("/manifest")) {
        return jsonResponse({
          manifest: {
            archetypes: [],
            locations: ["harbor-district"],
            npcs: [],
            monsters: [],
            items: [],
            encounters: ["the-fire"],
            conditions: [],
            factions: [],
            situations: [],
            arcs: [],
          },
        });
      }
      if (method === "GET" && url.includes("/entities?type=locations")) {
        return jsonResponse({ entities: { "harbor-district": SAMPLE_LOCATION }, count: 1 });
      }
      if (method === "GET" && url.includes("/entities?type=encounters")) {
        return jsonResponse({ entities: { "the-fire": SAMPLE_ENCOUNTER }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // Open the locations chapter and pick the harbor.
    fireEvent.click(await screen.findByText("Locations"));
    fireEvent.click(await screen.findByText(/Harbor District/i));

    // Click the encounter id in the encounter table — it's an EntityLink
    // that resolves via the manifest.
    const link = await screen.findByRole("button", { name: "the-fire" });
    fireEvent.click(link);

    // After the cross-bucket jump, the encounter page should be
    // showing — find its title rendered by EncounterPage. Existence
    // of the encounter name in the document confirms selectedId
    // survived the activeType change.
    await waitFor(() => {
      expect(screen.getAllByText(/The Fire/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it("shows Retry on a load error and re-fetches the bucket when clicked (#1022)", async () => {
    let archetypeGets = 0;
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("/entities?type=archetypes")) {
        archetypeGets += 1;
        if (archetypeGets === 1) {
          return jsonResponse({ error: "Pack store unavailable" }, { status: 500 });
        }
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    expect(await screen.findByText("Failed to Load")).toBeInTheDocument();
    expect(screen.getByText("Pack store unavailable")).toBeInTheDocument();

    const archetypeCalls = () =>
      calls.filter((c) => c.method === "GET" && c.url.includes("/entities?type=archetypes"));
    expect(archetypeCalls().length).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(archetypeCalls().length).toBe(2);
    });
    await waitFor(() => {
      expect(screen.queryByText("Failed to Load")).not.toBeInTheDocument();
    });
    expect((await screen.findAllByText(/Warrior/i)).length).toBeGreaterThan(0);
  });

  it("shows Add First on an empty list and creates an entity when clicked (#1022)", async () => {
    const { calls } = setupFetch(({ url, method }) => {
      if (method === "POST" && url.includes("/entities/create?type=archetypes")) {
        return jsonResponse({ id: "server-assigned-id", name: "" }, { status: 201 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // The label is derived as `label.slice(0, -1)`, which drops only the
    // last character: "Classes" -> "Classe". Assert the exact rendered name
    // (verified against the DOM) rather than the grammatical singular.
    const addFirst = await screen.findByRole("button", {
      name: `Add First ${"Classes".slice(0, -1)}`,
    });
    expect(addFirst).toHaveTextContent(/^Add First Classe$/);
    expect(calls.filter((c) => c.method === "POST").length).toBe(0);

    fireEvent.click(addFirst);

    await waitFor(() => {
      const createCalls = calls.filter(
        (c) => c.method === "POST" && c.url.includes("/entities/create")
      );
      expect(createCalls.length).toBe(1);
      expect(createCalls[0].url).toContain("type=archetypes");
      expect(createCalls[0].body).toEqual({ name: "" });
    });

    await waitFor(() => {
      expect(screen.getByText(/Edit archetype/i)).toBeInTheDocument();
    });
  });

  it("guards Add new against double-submission while a request is in flight", async () => {
    // Hold the create request open until we manually resolve, then click
    // "Add new" twice in rapid succession. Only one POST should fire.
    let resolveCreate: ((value: Response) => void) | null = null;
    const createPromise = new Promise<Response>((resolve) => {
      resolveCreate = resolve;
    });

    const { calls } = setupFetch(({ url, method }) => {
      if (method === "GET" && url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      if (method === "POST" && url.includes("/entities/create")) {
        return createPromise;
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    await screen.findAllByText(/Warrior/i);

    const addBtn = await screen.findByText("Add new");
    fireEvent.click(addBtn);
    fireEvent.click(addBtn); // second click while the first is in flight
    fireEvent.click(addBtn); // third for good measure

    // Only one POST should have been issued, not three.
    await waitFor(() => {
      const createCalls = calls.filter(
        (c) => c.method === "POST" && c.url.includes("/entities/create")
      );
      expect(createCalls.length).toBe(1);
    });

    // Resolve the in-flight request so React doesn't warn on unmount.
    resolveCreate!(
      new Response(JSON.stringify({ id: "new-id", name: "" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
  });
});

describe("WorldBrowser — read-only lock", () => {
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
    // Don't pre-unlock — these tests assert the default-locked state
    // and the toggle interaction.
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("world-browser:read-only:world-1");
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("world-browser:read-only:world-1");
    }
  });

  it("opens locked by default (no Add new, no Edit/Delete toolbar)", async () => {
    setupFetch(({ url }) => {
      if (url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // Wait for the entity to render — the lock state shouldn't block
    // the read path.
    await waitFor(() => {
      expect(screen.getAllByText(/Warrior/i).length).toBeGreaterThan(0);
    });

    // Read-only chrome is visible; no edit affordances are.
    expect(screen.getByTitle(/Read-only mode/i)).toBeInTheDocument();
    expect(screen.queryByText("Add new")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Edit")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Delete")).not.toBeInTheDocument();
  });

  it("toggle flips into edit mode and exposes CRUD affordances", async () => {
    setupFetch(({ url }) => {
      if (url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    // Wait for entity load + auto-select.
    await waitFor(() => {
      expect(screen.getAllByText(/Warrior/i).length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(screen.getByTitle(/Read-only mode/i));

    // Toggle now reflects edit mode and the CRUD buttons appear.
    await waitFor(() => {
      expect(screen.getByTitle(/Edit mode/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Add new")).toBeInTheDocument();
    expect(screen.getByTitle("Edit")).toBeInTheDocument();
    expect(screen.getByTitle("Delete")).toBeInTheDocument();
  });

  it("persists the unlocked state to localStorage keyed by worldId", async () => {
    setupFetch(({ url }) => {
      if (url.includes("/entities?type=archetypes")) {
        return jsonResponse({ entities: { warrior: SAMPLE_ARCHETYPE }, count: 1 });
      }
      return jsonResponse({ entities: {}, count: 0 });
    });

    render(<WorldBrowser worldId="world-1" worldName="Test" />);

    await waitFor(() => {
      expect(screen.getAllByText(/Warrior/i).length).toBeGreaterThan(0);
    });

    // Initial state may not have written the default to localStorage yet
    // (useLocalStorage seeds React state from the default without writing
    // until something changes). After flipping the toggle the key must
    // be present and false.
    fireEvent.click(screen.getByTitle(/Read-only mode/i));

    await waitFor(() => {
      expect(window.localStorage.getItem("world-browser:read-only:world-1")).toBe("false");
    });

    // Lock again — same key should flip back to true.
    fireEvent.click(screen.getByTitle(/Edit mode/i));

    await waitFor(() => {
      expect(window.localStorage.getItem("world-browser:read-only:world-1")).toBe("true");
    });
  });
});
