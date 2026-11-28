/**
 * #1025 part 1: the solo-wizard steps' Retry re-runs the fetch in place.
 * A page reload would throw away the selected world, archetype, name,
 * party setup and current step, so the component must stay mounted.
 *
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ArchetypeSelectionStep } from "../ArchetypeSelectionStep";
import { PartyConfigStep } from "../PartyConfigStep";
import { WorldSelectionStep } from "../WorldSelectionStep";

const archetype = {
  id: "warden",
  name: "Warden",
  tagline: "Holds the line",
  description: "A stalwart defender.",
  playstyle: "defensive",
  starting: { abilities: { STR: 2, AGI: 0, WIT: 0, CON: 1 }, hp: 8, maxHp: 8 },
  startingItems: [],
  features: [],
};

function failThenSucceed() {
  return vi
    .fn()
    .mockResolvedValueOnce({ ok: false, statusText: "Service Unavailable", json: async () => ({}) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ archetypes: [archetype] }) });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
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

describe("solo-wizard Retry refetches in place", () => {
  it("ArchetypeSelectionStep: Retry re-fetches and renders the list without remounting", async () => {
    const fetchMock = failThenSucceed();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <ArchetypeSelectionStep worldId="w1" selectedArchetypeId={null} onSelect={vi.fn()} />
    );
    const root = container.firstElementChild;

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Warden")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/worlds/w1/archetypes");
    expect(container.firstElementChild).toBe(root);
    expect(root).toBeInTheDocument();
  });

  it("PartyConfigStep: error state has a Retry that re-fetches and renders the list without remounting", async () => {
    const fetchMock = failThenSucceed();
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(
      <PartyConfigStep
        worldId="w1"
        playerArchetypeId="someone-else"
        partyEnabled
        partyMembers={[]}
        onToggleParty={vi.fn()}
        onAddMember={vi.fn()}
        onRemoveMember={vi.fn()}
        onSetMemberName={vi.fn()}
        onSetMemberPlaystyle={vi.fn()}
      />
    );
    const root = container.firstElementChild;

    expect(await screen.findByText("Failed to fetch archetypes: Service Unavailable")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Warden")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/worlds/w1/archetypes");
    expect(container.firstElementChild).toBe(root);
    expect(root).toBeInTheDocument();
  });
  it("WorldSelectionStep: Retry re-fetches the worlds and renders them without remounting", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, statusText: "Service Unavailable", json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ worlds: [{ id: "w1", name: "Port Miriam", genre: "fantasy" }] }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<WorldSelectionStep selectedWorldId={null} onSelect={vi.fn()} />);
    const root = container.firstElementChild;

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

    expect((await screen.findAllByText("Port Miriam"))[0]).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/worlds");
    expect(container.firstElementChild).toBe(root);
    expect(root).toBeInTheDocument();
  });
});
