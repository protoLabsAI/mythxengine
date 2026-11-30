// @vitest-environment jsdom
/**
 * SceneHud (#1291 M1.1): the minimal HUD over the scene image — a location
 * + time plate, a running-clocks plate (only with a running clock), and a
 * slim party strip (≤4 members, then the PC first and "+N"). No section
 * labels or turn counters; a clock revealed this turn plays the compacted
 * reveal, and renders filled at once under reduced motion.
 */
import React from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { CharacterSnapshot, ClockSnapshot } from "@mythxengine/types";
import { SceneHud, hudClocks, stripMembers } from "../SceneHud";
import { REVEAL_TIMING, revealDuration, tickDuration } from "../WorldPanel";

const RITUAL: ClockSnapshot = {
  id: "c1",
  name: "Cult Ritual",
  segments: 6,
  filled: 3,
  type: "countdown",
  doom: "The bell finishes its song",
  paused: false,
  playerVisible: true,
};

const OIL: ClockSnapshot = {
  id: "c2",
  name: "Lantern Oil",
  segments: 8,
  filled: 5,
  type: "countdown",
  paused: false,
  playerVisible: true,
};

const TIME = { day: 3, hour: 22, minute: 30, formatted: "Day 3, 22:30" };

function member(i: number, overrides: Partial<CharacterSnapshot> = {}): CharacterSnapshot {
  return {
    id: `m${i}`,
    name: `Member ${i}`,
    hp: 5 + i,
    maxHp: 12,
    conditions: [],
    isPlayer: false,
    portraitUrl: null,
    stress: { current: i % 4, max: 9 },
    ...overrides,
  };
}

/** n members; the player character sits third so "PC leads" is observable. */
function partyOf(n: number): CharacterSnapshot[] {
  return Array.from({ length: n }, (_, i) =>
    member(i + 1, i === 2 ? { isPlayer: true, name: "Bram" } : {})
  );
}

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? matches : false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))
  );
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const hud = () => screen.getByTestId("scene-hud");
const plate = (kind: string) => hud().querySelector<HTMLElement>(`[data-hud="${kind}"]`);
const clock = (id: string) => screen.getByTestId(`hud-clock-${id}`);
const members = () =>
  Array.from(hud().querySelectorAll<HTMLElement>("[data-member]")).map((m) => m.dataset.member);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SceneHud plates", () => {
  it("renders the location and time on the top-left plate", () => {
    render(<SceneHud location="The Sunken Stair" time={TIME} clocks={[]} party={partyOf(1)} />);
    const loc = plate("location");
    expect(loc).not.toBeNull();
    expect(within(loc as HTMLElement).getByText("The Sunken Stair")).toBeInTheDocument();
    expect(within(loc as HTMLElement).getByText("Day 3, 22:30")).toBeInTheDocument();
  });

  it("renders no clocks plate when no clock is running", () => {
    render(<SceneHud location="Docks" time={TIME} clocks={[]} party={partyOf(2)} />);
    expect(plate("clocks")).toBeNull();
    cleanup();
    // A paused and a finished clock are not running.
    render(
      <SceneHud
        location="Docks"
        time={TIME}
        clocks={[
          { ...RITUAL, paused: true },
          { ...OIL, filled: OIL.segments },
        ]}
        party={partyOf(2)}
      />
    );
    expect(plate("clocks")).toBeNull();
    expect(
      Array.from(hud().querySelectorAll("[data-hud]")).map((e) => e.getAttribute("data-hud"))
    ).toEqual(["location", "party"]);
  });

  it("renders running clocks as SegmentClocks on the clocks plate", () => {
    render(<SceneHud location="Docks" time={TIME} clocks={[OIL, RITUAL]} party={partyOf(1)} />);
    const clocks = plate("clocks") as HTMLElement;
    expect(
      within(clocks).getByRole("img", { name: "Cult Ritual: 3 of 6 segments filled" })
    ).toBeInTheDocument();
    expect(
      within(clocks).getByRole("img", { name: "Lantern Oil: 5 of 8 segments filled" })
    ).toBeInTheDocument();
    expect(clock(RITUAL.id).dataset.phase).toBe("settled");
  });

  it("draws all four members for a party of four", () => {
    render(<SceneHud location="Docks" time={TIME} clocks={[]} party={partyOf(4)} />);
    expect(members()).toEqual(["m1", "m2", "m3", "m4"]);
    expect(hud().querySelector("[data-hud-more]")).toBeNull();
  });

  it("sizes a solo member to a bounded width instead of stretching it across the art", () => {
    render(<SceneHud location="Docks" time={TIME} clocks={[]} party={partyOf(1)} />);
    const solo = hud().querySelector<HTMLElement>("[data-member]") as HTMLElement;
    expect(solo.className).toContain("w-48");
    expect(solo.className).not.toContain("flex-1");
    const strip = plate("party") as HTMLElement;
    expect(strip.className).not.toContain("flex-1");
    // Over the art the strip sits at its own width, not the column's stretch.
    expect(strip.className).toContain("self-start");
  });

  it("keeps a solo member bounded in the plate row too", () => {
    render(
      <SceneHud variant="row" location="Docks" time={TIME} clocks={[RITUAL]} party={partyOf(1)} />
    );
    const solo = hud().querySelector<HTMLElement>("[data-member]") as HTMLElement;
    expect(solo.className).toContain("w-48");
    expect(solo.className).not.toContain("flex-1");
    expect(plate("party")?.className).not.toContain("flex-1");
    // The clocks plate still pushes itself to the row's right edge.
    expect(plate("clocks")?.className).toContain("ml-auto");
  });

  it("gives every member of a full strip the same bounded width", () => {
    render(<SceneHud location="Docks" time={TIME} clocks={[]} party={partyOf(4)} />);
    for (const el of hud().querySelectorAll<HTMLElement>("[data-member]")) {
      expect(el.className).toContain("w-48");
      expect(el.className).not.toContain("flex-1");
    }
  });

  it("leads with the PC and folds the rest into +N for a party of six", () => {
    render(<SceneHud location="Docks" time={TIME} clocks={[]} party={partyOf(6)} />);
    const shown = members();
    expect(shown).toHaveLength(4);
    expect(shown[0]).toBe("m3");
    const more = hud().querySelector("[data-hud-more]");
    expect(more).toHaveTextContent("+2");
    expect(screen.getByText("and 2 more")).toHaveClass("sr-only");
  });

  it("exposes each member's HP and stress as named meters with no live region", () => {
    const party = [member(1, { name: "Bram", hp: 7, maxHp: 12, stress: { current: 2, max: 9 } })];
    render(<SceneHud location="Docks" time={TIME} clocks={[]} party={party} />);
    const hp = screen.getByRole("meter", { name: "Bram health" });
    expect(hp).toHaveAttribute("aria-valuenow", "7");
    expect(hp).toHaveAttribute("aria-valuemax", "12");
    const stress = screen.getByRole("meter", { name: "Bram stress" });
    expect(stress).toHaveAttribute("aria-valuenow", "2");
    expect(stress).toHaveAttribute("aria-valuemax", "9");
    expect(hud().querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
  });

  it("draws no section labels, eyebrows or turn counters", () => {
    render(
      <SceneHud
        location="The Sunken Stair"
        time={TIME}
        clocks={[RITUAL, OIL]}
        party={partyOf(6)}
        revealedClockIds={[RITUAL.id]}
      />
    );
    const walker = document.createTreeWalker(hud(), NodeFilter.SHOW_TEXT);
    const texts: string[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n.textContent ?? "");
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) {
      expect(t).not.toMatch(/\b(PARTY|WORLD|WHERE)\b/i);
      expect(t).not.toMatch(/\bturn\s*\d+/i);
      expect(t).not.toMatch(/\bbeat\b/i);
    }
  });
});

describe("SceneHud clock reveal", () => {
  it("plays the reveal for a clock in revealedClockIds: slide → name → doom → fill → settled", () => {
    vi.useFakeTimers();
    stubReducedMotion(false);
    render(
      <SceneHud
        location="Docks"
        time={TIME}
        clocks={[OIL, RITUAL]}
        party={partyOf(1)}
        revealedClockIds={[RITUAL.id]}
        animateReveal
      />
    );
    const c = clock(RITUAL.id);
    expect(c.dataset.phase).toBe("slide");
    expect(c.dataset.filled).toBe("0");
    expect(c.className).toContain("border-[var(--warning)]");
    // Unrevealed clock is unaffected.
    expect(clock(OIL.id).dataset.phase).toBe("settled");

    advance(REVEAL_TIMING.slide);
    expect(c.dataset.phase).toBe("name");
    expect(within(c).getByText("Cult Ritual")).toBeInTheDocument();
    expect(screen.queryByTestId("hud-clock-doom")).not.toBeInTheDocument();

    advance(REVEAL_TIMING.name);
    expect(c.dataset.phase).toBe("doom");
    expect(screen.getByTestId("hud-clock-doom")).toHaveTextContent(RITUAL.doom ?? "");

    advance(REVEAL_TIMING.doom);
    expect(c.dataset.phase).toBe("fill");
    expect(c.dataset.filled).toBe("1");
    advance(REVEAL_TIMING.segment * 2);
    expect(c.dataset.filled).toBe("3");

    advance(revealDuration(RITUAL.filled));
    expect(c.dataset.phase).toBe("settled");
    expect(c.className).not.toContain("--warning");
    expect(screen.queryByTestId("hud-clock-doom")).not.toBeInTheDocument();
    expect(
      within(c).getByRole("img", { name: "Cult Ritual: 3 of 6 segments filled" })
    ).toBeInTheDocument();
  });

  it("renders a revealed clock filled at once under reduced motion", () => {
    vi.useFakeTimers();
    stubReducedMotion(true);
    render(
      <SceneHud
        location="Docks"
        time={TIME}
        clocks={[RITUAL]}
        party={partyOf(1)}
        revealedClockIds={[RITUAL.id]}
        animateReveal
      />
    );
    const c = clock(RITUAL.id);
    expect(c.dataset.phase).toBe("settled");
    expect(c.dataset.filled).toBe(String(RITUAL.filled));
    expect(c.className).not.toContain("--warning");
    expect(
      within(c).getByRole("img", { name: "Cult Ritual: 3 of 6 segments filled" })
    ).toBeInTheDocument();
  });

  it("renders a revealed clock settled when it is not the live beat", () => {
    stubReducedMotion(false);
    render(
      <SceneHud
        location="Docks"
        clocks={[RITUAL]}
        party={partyOf(1)}
        revealedClockIds={[RITUAL.id]}
      />
    );
    expect(clock(RITUAL.id).dataset.phase).toBe("settled");
    expect(clock(RITUAL.id).dataset.filled).toBe("3");
  });

  it("does not replay a reveal after the HUD rerenders the same frame", () => {
    vi.useFakeTimers();
    stubReducedMotion(false);
    const props = {
      location: "Docks",
      clocks: [RITUAL],
      party: partyOf(1),
      revealedClockIds: [RITUAL.id],
    };
    const { rerender } = render(<SceneHud {...props} animateReveal />);
    advance(revealDuration(RITUAL.filled));
    expect(clock(RITUAL.id).dataset.phase).toBe("settled");
    // Page away (no live beat), then back: the clock stays settled.
    rerender(<SceneHud {...props} clocks={[]} animateReveal={false} />);
    rerender(<SceneHud {...props} animateReveal />);
    expect(clock(RITUAL.id).dataset.phase).toBe("settled");
  });

  it("pulses a ticked clock while its new segment fills, then settles", () => {
    vi.useFakeTimers();
    stubReducedMotion(false);
    render(
      <SceneHud
        location="Docks"
        clocks={[OIL]}
        party={partyOf(1)}
        tickedClockIds={[OIL.id]}
        animateReveal
      />
    );
    const c = clock(OIL.id);
    expect(c.dataset.phase).toBe("fill");
    expect(c.dataset.filled).toBe(String(OIL.filled - 1));
    expect(c.className).toContain("animate-pulse");
    advance(REVEAL_TIMING.segment);
    expect(c.dataset.filled).toBe(String(OIL.filled));
    advance(tickDuration());
    expect(c.dataset.phase).toBe("settled");
    expect(c.className).not.toContain("animate-pulse");
  });

  it("keeps a clock that ticked to doom on the plate for its tick", () => {
    const done = { ...OIL, filled: OIL.segments };
    expect(hudClocks([done])).toEqual([]);
    expect(hudClocks([done], new Set([done.id]))).toEqual([done]);
  });
});

describe("stripMembers", () => {
  it("leads with the first player character past four", () => {
    const party = partyOf(5);
    const { shown, hidden } = stripMembers(party);
    expect(shown.map((m) => m.id)).toEqual(["m3", "m1", "m2", "m4"]);
    expect(hidden).toBe(1);
  });
});

describe("SceneHud plate row (no art configured)", () => {
  it("lays the same plates out as one ~40px row, in flow rather than over art", () => {
    render(
      <SceneHud variant="row" location="Docks" time={TIME} clocks={[RITUAL]} party={partyOf(2)} />
    );
    const row = hud();
    expect(row.dataset.band).toBe("plates");
    expect(row.className).toContain("h-10");
    expect(row.className).not.toContain("absolute");
    expect(
      Array.from(row.querySelectorAll("[data-hud]")).map((e) => e.getAttribute("data-hud"))
    ).toEqual(["location", "party", "clocks"]);
    // Location and time share one line.
    expect(plate("location")?.className).not.toContain("flex-col");
    expect(within(plate("location") as HTMLElement).getByText("Day 3, 22:30")).toBeInTheDocument();
    expect(members()).toEqual(["m1", "m2"]);
  });

  it("lays two or more clocks side by side in the row, scrolling sideways instead of clipping", () => {
    const clocks = ["a", "b", "c"].map((id) => ({ ...RITUAL, id, name: `Clock ${id}` }));
    render(<SceneHud variant="row" location="Docks" clocks={clocks} party={partyOf(2)} />);
    const plateEl = plate("clocks") as HTMLElement;
    // Stacked, a second clock would overflow the row's 40px and be cut off.
    expect(plateEl.className).toContain("flex-row");
    expect(plateEl.className).not.toContain("flex-col");
    expect(plateEl.className).toContain("overflow-x-auto");
    expect(plateEl.className).toContain("min-w-0");
    for (const id of ["a", "b", "c"]) expect(clock(id)).toBeInTheDocument();
  });

  it("keeps the overlay's clocks stacked", () => {
    render(<SceneHud location="Docks" clocks={[RITUAL, { ...RITUAL, id: "c2" }]} party={[]} />);
    expect(plate("clocks")?.className).toContain("flex-col");
  });

  it("is the overlay by default", () => {
    render(<SceneHud location="Docks" time={TIME} clocks={[]} party={partyOf(1)} />);
    expect(hud().className).toContain("absolute");
    expect(hud().dataset.band).toBeUndefined();
  });
});
