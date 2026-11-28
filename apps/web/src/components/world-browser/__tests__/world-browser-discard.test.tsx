/**
 * Unsaved-changes guard tests for WorldBrowser (#1086 part 2).
 *
 * `requestNavigation` defers a navigation behind a "discard?" confirm
 * while the inline editor holds unsaved edits; `cancelDiscard` drops the
 * deferred navigation and `confirmDiscardAndNavigate` closes the editor
 * and runs it. Covered here:
 *   (a) dirty editor + TOC entry / chapter click → confirm opens, no nav
 *   (b) Stay → confirm closes, same entity, draft kept
 *   (c) Discard & go → draft discarded, navigation applied
 *   (d) clean editor → navigation goes straight through, no confirm
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WorldBrowser } from "../WorldBrowser";

const WARRIOR = {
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

const ROGUE = {
  id: "rogue",
  name: "Rogue",
  tagline: "A quiet knife in the dark",
  description: "Quick and sly.",
  starting: { abilities: { STR: 0, AGI: 2, WIT: 1, CON: 0 }, hp: 8, maxHp: 8 },
  startingItems: [],
  features: [],
  playstyle: "Skirmisher.",
  background: "Street thief.",
  flavor: "Never seen twice.",
};

interface FetchCall {
  url: string;
  method: string;
}

function setupFetch() {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = typeof url === "string" ? url : url.toString();
      const method = init?.method ?? "GET";
      calls.push({ url: u, method });
      if (method === "GET" && u.includes("type=archetypes")) {
        return jsonResponse({ entities: { warrior: WARRIOR, rogue: ROGUE }, count: 2 });
      }
      // Schema + manifest endpoints: a 404 leaves the editor on its
      // schema-less fallback and cross-entity links unresolved, which is
      // all these tests need.
      if (u.includes("/schema/") || u.endsWith("/manifest")) {
        return jsonResponse({ error: "not found" }, 404);
      }
      return jsonResponse({ entities: {}, count: 0 });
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

const READ_ONLY_KEY = "world-browser:read-only:world-1";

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
  // The Edit affordance only appears once the world is unlocked.
  window.localStorage.setItem(READ_ONLY_KEY, JSON.stringify(false));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.removeItem(READ_ONLY_KEY);
});

/** Render, wait for the auto-selected Warrior, and open its editor. */
async function openWarriorEditor(container: HTMLElement) {
  await waitFor(() => expect(container.textContent).toMatch(/A hardened fighter/));
  fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
  return await screen.findByDisplayValue("Warrior");
}

async function makeDirty(container: HTMLElement) {
  const nameInput = await openWarriorEditor(container);
  fireEvent.change(nameInput, { target: { value: "Warrior (renamed)" } });
  // The editor shows its "unsaved" cue once the dirty state lands.
  await screen.findByDisplayValue("Warrior (renamed)");
  await waitFor(() => expect(screen.getByTitle("Discard changes")).toBeInTheDocument());
}

describe("WorldBrowser unsaved-changes guard", () => {
  it("(a) opens the discard confirm and does not navigate when another entry is clicked while dirty", async () => {
    setupFetch();
    const { container } = render(<WorldBrowser worldId="world-1" worldName="Test" />);
    await makeDirty(container);

    fireEvent.click(screen.getByRole("button", { name: "Rogue" }));

    expect(await screen.findByRole("alertdialog")).toHaveTextContent(/Unsaved changes/i);
    // Still editing the Warrior — Rogue's page never rendered.
    expect(screen.getByDisplayValue("Warrior (renamed)")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/quiet knife in the dark/);
  });

  it("(a) opens the discard confirm and does not switch chapter when another type is clicked while dirty", async () => {
    const { calls } = setupFetch();
    const { container } = render(<WorldBrowser worldId="world-1" worldName="Test" />);
    await makeDirty(container);

    fireEvent.click(screen.getByRole("button", { name: /^NPCs$/ }));

    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Warrior (renamed)")).toBeInTheDocument();
    // The chapter switch was deferred, so the NPC bucket was never fetched.
    expect(calls.some((c) => c.url.includes("type=npcs"))).toBe(false);
  });

  it("(b) Stay closes the confirm, keeps the current entity and keeps the draft", async () => {
    setupFetch();
    const { container } = render(<WorldBrowser worldId="world-1" worldName="Test" />);
    await makeDirty(container);

    fireEvent.click(screen.getByRole("button", { name: "Rogue" }));
    await screen.findByRole("alertdialog");

    fireEvent.click(screen.getByRole("button", { name: "Stay" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByDisplayValue("Warrior (renamed)")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/quiet knife in the dark/);

    // The guard is still armed: the draft is still dirty, so another
    // navigation attempt prompts again rather than slipping through.
    fireEvent.click(screen.getByRole("button", { name: "Rogue" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  });

  it("(c) Discard & go drops the draft and navigates to the requested entry", async () => {
    setupFetch();
    const { container } = render(<WorldBrowser worldId="world-1" worldName="Test" />);
    await makeDirty(container);

    fireEvent.click(screen.getByRole("button", { name: "Rogue" }));
    await screen.findByRole("alertdialog");

    fireEvent.click(screen.getByRole("button", { name: "Discard & go" }));

    await waitFor(() => expect(container.textContent).toMatch(/quiet knife in the dark/));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByDisplayValue("Warrior (renamed)")).toBeNull();
    expect(screen.queryByTitle("Discard changes")).toBeNull();

    // Going back to the Warrior shows the saved data, not the discarded
    // draft, and with the editor clean the move needs no confirm.
    fireEvent.click(screen.getByRole("button", { name: "Warrior" }));
    await waitFor(() => expect(container.textContent).toMatch(/A hardened fighter/));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(container.textContent).not.toMatch(/Warrior \(renamed\)/);
  });

  it("(d) navigates straight through with no confirm when the open editor is clean", async () => {
    setupFetch();
    const { container } = render(<WorldBrowser worldId="world-1" worldName="Test" />);
    await openWarriorEditor(container);

    fireEvent.click(screen.getByRole("button", { name: "Rogue" }));

    await waitFor(() => expect(container.textContent).toMatch(/quiet knife in the dark/));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByDisplayValue("Warrior")).toBeNull();
  });
});
