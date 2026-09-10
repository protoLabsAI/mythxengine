/**
 * Name suggestions through the solo wizard (#722).
 *
 * Every GET /api/worlds/:id/name-suggestions is a model round trip, and
 * one character creation used to fire five: the name step and the submit
 * both fetched, the step refetched on every remount (twice under dev
 * Strict Mode), and nothing was cancelled, so calls landed after the
 * session existed. The wizard now makes one request per (world,
 * archetype), only from the name step, and cancels it when it unmounts.
 *
 * Runs the real wizard, name step and hook; the steps around the name
 * step are stand-ins that drive the wizard's callbacks.
 *
 * @vitest-environment jsdom
 */

import React, { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type {
  ArchetypeSelectionStepProps,
  PartyConfigStepProps,
  WorldSelectionStepProps,
} from "@/components/solo-wizard";
import NewSoloClient from "../NewSoloClient";

const ids = vi.hoisted(() => ({
  world: "amber-coast",
  voidWitch: "archetype:void-witch",
  ironMonk: "archetype:iron-monk",
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/solo/new",
}));
vi.mock("@/components/layouts", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AppBar: () => null,
}));
vi.mock("@/components/settings", () => ({
  ConfigSetupGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/solo-wizard", async (importActual) => {
  const actual = await importActual<typeof import("@/components/solo-wizard")>();
  return {
    ...actual,
    WizardProgress: () => null,
    WorldSelectionStep: ({ onSelect }: WorldSelectionStepProps) => (
      <button type="button" onClick={() => onSelect(ids.world, "Amber Coast")}>
        Amber Coast
      </button>
    ),
    ArchetypeSelectionStep: ({ onSelect }: ArchetypeSelectionStepProps) => (
      <>
        <button type="button" onClick={() => onSelect(ids.voidWitch, "Void Witch")}>
          Void Witch
        </button>
        <button type="button" onClick={() => onSelect(ids.ironMonk, "Iron Monk")}>
          Iron Monk
        </button>
      </>
    ),
    PartyConfigStep: ({ onToggleParty, onAddMember }: PartyConfigStepProps) => (
      <>
        <button type="button" onClick={() => onToggleParty(true)}>
          Enable party
        </button>
        <button type="button" onClick={() => onAddMember(ids.ironMonk, "Iron Monk")}>
          Add Iron Monk
        </button>
      </>
    ),
  };
});

const NAMES = ["Nyx", "Sable", "Wren", "Corvin"];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

interface NameRequest {
  url: URL;
  signal: AbortSignal | undefined;
  respond: (response: Response) => void;
}

/** Name-suggestion requests stay pending until a test answers them. */
function mockServer() {
  const nameRequests: NameRequest[] = [];
  const characters: Array<Record<string, unknown>> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname.endsWith("/name-suggestions")) {
        return new Promise<Response>((respond) => {
          nameRequests.push({ url, signal: init.signal ?? undefined, respond });
        });
      }
      if (url.pathname.endsWith("/characters")) {
        characters.push(JSON.parse(String(init.body)));
        return Promise.resolve(json({ characterId: `char-${characters.length}` }));
      }
      return Promise.resolve(json({}));
    })
  );
  return { nameRequests, characters };
}

async function answer(request: NameRequest, response: Response) {
  await act(async () => request.respond(response));
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

/** World → archetype → the name step. */
function goToNameStep(archetype = "Void Witch") {
  click("Amber Coast");
  click("Next");
  click(archetype);
  click("Next");
}

beforeEach(() => {
  router.push.mockReset();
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("solo wizard name suggestions", () => {
  it("asks once per (world, archetype), however often the name step is visited", async () => {
    const { nameRequests } = mockServer();
    // Dev runs under Strict Mode, which is where the doubled requests came from.
    render(
      <StrictMode>
        <NewSoloClient />
      </StrictMode>
    );

    goToNameStep();
    expect(nameRequests).toHaveLength(1);
    expect(nameRequests[0].url.pathname).toBe(`/api/worlds/${ids.world}/name-suggestions`);
    expect(Object.fromEntries(nameRequests[0].url.searchParams)).toEqual({
      archetypeId: ids.voidWitch,
      count: "4",
    });
    await answer(nameRequests[0], json({ suggestions: NAMES }));
    expect(screen.getByRole("button", { name: "Nyx" })).toBeVisible();

    // Party step and back: the name step shows the same answer.
    click("Next");
    click("Back");
    expect(screen.getByRole("button", { name: "Nyx" })).toBeVisible();
    expect(nameRequests).toHaveLength(1);

    // Another archetype is another request — once.
    click("Back");
    click("Iron Monk");
    click("Next");
    expect(nameRequests).toHaveLength(2);
    expect(nameRequests[1].url.searchParams.get("archetypeId")).toBe(ids.ironMonk);
    await answer(nameRequests[1], json({ suggestions: ["Tor", "Hale"] }));
    expect(screen.getByRole("button", { name: "Tor" })).toBeVisible();

    // Switching back to the first archetype reuses its answer.
    click("Back");
    click("Void Witch");
    click("Next");
    expect(screen.getByRole("button", { name: "Nyx" })).toBeVisible();
    expect(nameRequests).toHaveLength(2);
  });

  it("fills a blank name from the name step's answer without asking again", async () => {
    const { nameRequests, characters } = mockServer();
    render(<NewSoloClient />);

    goToNameStep();
    await answer(nameRequests[0], json({ suggestions: NAMES }));
    click("Next");
    click("Start Adventure");

    expect(nameRequests).toHaveLength(1);
    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    expect(nameRequests).toHaveLength(1);
    expect(characters).toEqual([expect.objectContaining({ name: "Nyx", isPlayer: true })]);
  });

  it("waits for a request still in flight when the player leaves the name step early", async () => {
    const { nameRequests, characters } = mockServer();
    render(<NewSoloClient />);

    goToNameStep();
    click("Next");
    click("Start Adventure");

    // Leaving the step neither cancels the request nor starts another.
    expect(nameRequests).toHaveLength(1);
    expect(nameRequests[0].signal?.aborted).toBe(false);
    expect(screen.getByRole("button", { name: /starting/i })).toBeDisabled();
    expect(characters).toHaveLength(0);

    await answer(nameRequests[0], json({ suggestions: NAMES }));
    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    expect(nameRequests).toHaveLength(1);
    expect(characters).toEqual([expect.objectContaining({ name: "Nyx", isPlayer: true })]);
  });

  it("gives blank companions the suggestions nobody has taken", async () => {
    const { nameRequests, characters } = mockServer();
    render(<NewSoloClient />);

    goToNameStep();
    await answer(nameRequests[0], json({ suggestions: NAMES }));
    click("Nyx");
    click("Next");
    click("Enable party");
    click("Add Iron Monk");
    click("Start Adventure");

    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    expect(nameRequests).toHaveLength(1);
    expect(characters.map(({ name, isPlayer }) => ({ name, isPlayer }))).toEqual([
      { name: "Nyx", isPlayer: true },
      { name: "Sable", isPlayer: false },
    ]);
  });

  it("falls back to the class name when suggestions failed, without asking again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { nameRequests, characters } = mockServer();
    render(<NewSoloClient />);

    goToNameStep();
    await answer(nameRequests[0], json({ error: "unavailable" }, 503));
    expect(screen.getByText(/couldn't load suggestions/i)).toBeVisible();
    click("Next");
    click("Start Adventure");

    await waitFor(() => expect(router.push).toHaveBeenCalledOnce());
    expect(nameRequests).toHaveLength(1);
    expect(characters).toEqual([expect.objectContaining({ name: "Void Witch", isPlayer: true })]);
  });

  it("re-rolls once when the player asks for fresh suggestions", async () => {
    const { nameRequests } = mockServer();
    render(<NewSoloClient />);

    goToNameStep();
    await answer(nameRequests[0], json({ suggestions: NAMES }));
    click("Refresh suggestions");

    expect(nameRequests).toHaveLength(2);
    expect(screen.getByText("Loading suggestions...")).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh suggestions" })).toBeDisabled();
    await answer(nameRequests[1], json({ suggestions: ["Ash", "Moth"] }));
    expect(screen.getByRole("button", { name: "Ash" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Nyx" })).not.toBeInTheDocument();
  });

  it("cancels the request when the wizard unmounts", () => {
    const { nameRequests } = mockServer();
    const { unmount } = render(<NewSoloClient />);

    goToNameStep();
    expect(nameRequests[0].signal?.aborted).toBe(false);

    unmount();
    expect(nameRequests[0].signal?.aborted).toBe(true);
  });
});
