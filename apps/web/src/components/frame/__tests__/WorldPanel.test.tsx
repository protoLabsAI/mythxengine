// @vitest-environment jsdom
/**
 * WorldPanel clock reveal set piece (#579 part 3): a clock in
 * `revealedClockIds` steps slide → name → doom → fill → settled on the live
 * beat, and renders settled at once with reduced motion or without the live
 * beat. Clocks that were already showing render as before.
 */
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { ClockSnapshot } from "@mythxengine/types";
import { REVEAL_TIMING, revealDuration, tickDuration, WorldPanel } from "../WorldPanel";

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

const CLOCKS = [OIL, RITUAL];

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

const row = (id: string) => screen.getByTestId(`clock-row-${id}`);

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("WorldPanel", () => {
  it("renders every clock as a normal row with no reveal ids", () => {
    render(<WorldPanel clocks={CLOCKS} location="Docks" animateReveal />);
    for (const c of CLOCKS) {
      const r = row(c.id);
      expect(r.dataset.phase).toBe("settled");
      expect(r).toHaveTextContent(`${c.name}${c.filled}/${c.segments}`);
      expect(r.className).not.toContain("--warning");
      expect(r.querySelector(".animate-pixel-fade-in")).toBeNull();
      expect(r.getAttribute("title") ?? undefined).toBe(c.doom);
    }
    expect(screen.queryByTestId("clock-doom")).not.toBeInTheDocument();
    expect(screen.queryByText(/revealed/i)).not.toBeInTheDocument();
  });

  it("keeps the critical treatment on a normal row one stage from doom", () => {
    render(<WorldPanel clocks={[{ ...OIL, filled: 7 }]} location={null} />);
    expect(row(OIL.id).className).toContain("border-[var(--error)]");
    expect(row(OIL.id)).toHaveTextContent(/one stage left/i);
  });

  it("steps a revealed clock slide → name → doom → fill → settled on the live beat", () => {
    vi.useFakeTimers();
    render(
      <WorldPanel clocks={CLOCKS} location="Docks" revealedClockIds={[RITUAL.id]} animateReveal />
    );
    const r = row(RITUAL.id);
    expect(r.dataset.phase).toBe("slide");
    expect(r.className).toContain("border-[var(--warning)]");
    expect(r).not.toHaveTextContent(RITUAL.name);

    advance(REVEAL_TIMING.slide);
    expect(r.dataset.phase).toBe("name");
    expect(r).toHaveTextContent(RITUAL.name);
    expect(screen.queryByTestId("clock-doom")).not.toBeInTheDocument();

    advance(REVEAL_TIMING.name);
    expect(r.dataset.phase).toBe("doom");
    expect(screen.getByTestId("clock-doom")).toHaveTextContent(RITUAL.doom ?? "");
    expect(screen.getByTestId("clock-doom").className).toContain("animate-pixel-fade-in");
    expect(screen.getByTestId("clock-doom").className).toContain("text-[length:var(--typo-label)]");

    advance(REVEAL_TIMING.doom);
    expect(r.dataset.phase).toBe("fill");
    expect(r.dataset.filled).toBe("1");
    advance(REVEAL_TIMING.segment);
    expect(r.dataset.filled).toBe("2");
    advance(REVEAL_TIMING.segment);
    expect(r.dataset.filled).toBe("3");
    expect(r.className).toContain("border-[var(--warning)]");

    advance(REVEAL_TIMING.settle);
    expect(r.dataset.phase).toBe("settled");
    expect(r.className).not.toContain("--warning");
    expect(r.dataset.critical).toBe("false");
    expect(r).toHaveTextContent(`${RITUAL.filled}/${RITUAL.segments}`);
    expect(screen.queryByTestId("clock-doom")).not.toBeInTheDocument();
    // The clock that was already showing never animated.
    expect(row(OIL.id).dataset.phase).toBe("settled");
    expect(screen.queryByText(/revealed/i)).not.toBeInTheDocument();
  });

  it("settles a revealed clock at its last stage into the critical treatment", () => {
    vi.useFakeTimers();
    const critical = { ...RITUAL, filled: RITUAL.segments - 1 };
    render(
      <WorldPanel
        clocks={[critical]}
        location={null}
        revealedClockIds={[critical.id]}
        animateReveal
      />
    );
    expect(row(critical.id).dataset.critical).toBe("false");
    advance(revealDuration(critical.filled));
    expect(row(critical.id).dataset.phase).toBe("settled");
    expect(row(critical.id).dataset.critical).toBe("true");
    expect(row(critical.id).className).toContain("border-[var(--error)]");
    expect(row(critical.id)).toHaveTextContent(/one stage left/i);
  });

  it("renders a revealed clock settled at once with reduced motion", () => {
    stubReducedMotion(true);
    render(
      <WorldPanel clocks={CLOCKS} location={null} revealedClockIds={[RITUAL.id]} animateReveal />
    );
    const r = row(RITUAL.id);
    expect(r.dataset.phase).toBe("settled");
    expect(r).toHaveTextContent(`${RITUAL.name}${RITUAL.filled}/${RITUAL.segments}`);
    expect(r.className).not.toContain("--warning");
    expect(r.querySelector(".animate-pixel-fade-in")).toBeNull();
  });

  it("renders a revealed clock settled at once without the live beat", () => {
    render(<WorldPanel clocks={CLOCKS} location={null} revealedClockIds={[RITUAL.id]} />);
    const r = row(RITUAL.id);
    expect(r.dataset.phase).toBe("settled");
    expect(r).toHaveTextContent(`${RITUAL.filled}/${RITUAL.segments}`);
    expect(r.className).not.toContain("--warning");
  });

  it("settles a reveal in progress when the live beat goes away (history paging)", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <WorldPanel clocks={CLOCKS} location={null} revealedClockIds={[RITUAL.id]} animateReveal />
    );
    expect(row(RITUAL.id).dataset.phase).toBe("slide");
    rerender(
      <WorldPanel
        clocks={CLOCKS}
        location={null}
        revealedClockIds={[RITUAL.id]}
        animateReveal={false}
      />
    );
    expect(row(RITUAL.id).dataset.phase).toBe("settled");
    // Back on the live beat: the reveal the player already saw does not replay.
    rerender(
      <WorldPanel clocks={CLOCKS} location={null} revealedClockIds={[RITUAL.id]} animateReveal />
    );
    expect(row(RITUAL.id).dataset.phase).toBe("settled");
    advance(revealDuration(RITUAL.filled));
    expect(row(RITUAL.id).dataset.phase).toBe("settled");
  });

  it("does not replay a reveal after paging to a past turn and back", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <WorldPanel clocks={CLOCKS} location={null} revealedClockIds={[RITUAL.id]} animateReveal />
    );
    advance(revealDuration(RITUAL.filled));
    // A past turn: the clock shows as a normal row.
    rerender(<WorldPanel clocks={CLOCKS} location={null} revealedClockIds={[]} />);
    expect(row(RITUAL.id).dataset.phase).toBe("settled");
    // Back to the live turn.
    rerender(
      <WorldPanel clocks={CLOCKS} location={null} revealedClockIds={[RITUAL.id]} animateReveal />
    );
    expect(row(RITUAL.id).dataset.phase).toBe("settled");
  });

  describe("clock tick (#1259)", () => {
    it("pulses a ticked row from its previous count to the new segment, then settles", () => {
      vi.useFakeTimers();
      render(
        <WorldPanel clocks={CLOCKS} location={null} tickedClockIds={[RITUAL.id]} animateReveal />
      );
      const r = row(RITUAL.id);
      expect(r.dataset.phase).not.toBe("settled");
      expect(r.className).toContain("border-pixel border-[var(--warning)] p-1.5");
      expect(r.dataset.filled).toBe(String(RITUAL.filled - 1));
      expect(r).toHaveTextContent(`${RITUAL.filled - 1}/${RITUAL.segments}`);
      expect(screen.getByText(RITUAL.name).className).toContain("animate-pulse");
      // No doom line, no chip — the row itself carries the tick.
      expect(screen.queryByTestId("clock-doom")).not.toBeInTheDocument();
      expect(screen.queryByText(/tick/i)).not.toBeInTheDocument();

      advance(REVEAL_TIMING.segment);
      expect(r.dataset.filled).toBe(String(RITUAL.filled));
      const segment = screen.getByTestId("clock-tick-segment");
      expect(segment.className).toContain("animate-pixel-fade-in");
      expect(r.className).toContain("border-[var(--warning)]");

      advance(REVEAL_TIMING.settle);
      expect(r.dataset.phase).toBe("settled");
      expect(r.dataset.filled).toBe(String(RITUAL.filled));
      expect(r.className).not.toContain("--warning");
      expect(r.querySelector(".animate-pixel-fade-in")).toBeNull();
      expect(row(OIL.id).dataset.phase).toBe("settled");
    });

    it("clamps the starting count at 0 for a first tick", () => {
      vi.useFakeTimers();
      const fresh = { ...RITUAL, filled: 0 };
      render(
        <WorldPanel clocks={[fresh]} location={null} tickedClockIds={[fresh.id]} animateReveal />
      );
      expect(row(fresh.id).dataset.filled).toBe("0");
      advance(tickDuration());
      expect(row(fresh.id).dataset.phase).toBe("settled");
    });

    it("settles a tick to its last stage into the critical treatment", () => {
      vi.useFakeTimers();
      const critical = { ...RITUAL, filled: RITUAL.segments - 1 };
      render(
        <WorldPanel
          clocks={[critical]}
          location={null}
          tickedClockIds={[critical.id]}
          animateReveal
        />
      );
      expect(row(critical.id).dataset.critical).toBe("false");
      advance(tickDuration());
      expect(row(critical.id).dataset.critical).toBe("true");
      expect(row(critical.id).className).toContain("border-[var(--error)]");
      expect(row(critical.id)).toHaveTextContent(/one stage left/i);
    });

    it("renders a ticked row settled at once without the live beat", () => {
      render(<WorldPanel clocks={CLOCKS} location={null} tickedClockIds={[RITUAL.id]} />);
      const r = row(RITUAL.id);
      expect(r.dataset.phase).toBe("settled");
      expect(r.dataset.filled).toBe(String(RITUAL.filled));
      expect(r.className).not.toContain("--warning");
      expect(r.querySelector(".animate-pixel-fade-in")).toBeNull();
    });

    it("renders a ticked row settled at once with reduced motion", () => {
      stubReducedMotion(true);
      render(
        <WorldPanel clocks={CLOCKS} location={null} tickedClockIds={[RITUAL.id]} animateReveal />
      );
      const r = row(RITUAL.id);
      expect(r.dataset.phase).toBe("settled");
      expect(r.dataset.filled).toBe(String(RITUAL.filled));
      expect(r.className).not.toContain("--warning");
      expect(r.querySelector(".animate-pixel-fade-in")).toBeNull();
    });

    it("plays only the reveal for a clock both revealed and ticked", () => {
      vi.useFakeTimers();
      render(
        <WorldPanel
          clocks={CLOCKS}
          location={null}
          revealedClockIds={[RITUAL.id]}
          tickedClockIds={[RITUAL.id]}
          animateReveal
        />
      );
      const r = row(RITUAL.id);
      expect(r.dataset.phase).toBe("slide");
      advance(revealDuration(RITUAL.filled));
      expect(r.dataset.phase).toBe("settled");
      expect(screen.queryByTestId("clock-tick-segment")).not.toBeInTheDocument();
      advance(tickDuration());
      expect(row(RITUAL.id).dataset.phase).toBe("settled");
    });

    it("does not replay a tick on re-render, or after paging away and back", () => {
      vi.useFakeTimers();
      const { rerender } = render(
        <WorldPanel clocks={CLOCKS} location={null} tickedClockIds={[RITUAL.id]} animateReveal />
      );
      advance(tickDuration());
      expect(row(RITUAL.id).dataset.phase).toBe("settled");
      rerender(
        <WorldPanel clocks={CLOCKS} location={null} tickedClockIds={[RITUAL.id]} animateReveal />
      );
      expect(row(RITUAL.id).dataset.phase).toBe("settled");
      // A past turn shows the clock as a normal row; back on the live beat
      // the same tick stays settled.
      rerender(<WorldPanel clocks={CLOCKS} location={null} />);
      rerender(
        <WorldPanel clocks={CLOCKS} location={null} tickedClockIds={[RITUAL.id]} animateReveal />
      );
      expect(row(RITUAL.id).dataset.phase).toBe("settled");
      expect(row(RITUAL.id).dataset.filled).toBe(String(RITUAL.filled));
    });

    it("plays a later tick of the same clock", () => {
      vi.useFakeTimers();
      const { rerender } = render(
        <WorldPanel clocks={[RITUAL]} location={null} tickedClockIds={[RITUAL.id]} animateReveal />
      );
      advance(tickDuration());
      rerender(<WorldPanel clocks={[RITUAL]} location={null} />);
      const next = { ...RITUAL, filled: RITUAL.filled + 1 };
      rerender(
        <WorldPanel clocks={[next]} location={null} tickedClockIds={[next.id]} animateReveal />
      );
      expect(row(next.id).dataset.phase).not.toBe("settled");
      expect(row(next.id).dataset.filled).toBe(String(RITUAL.filled));
    });

    it("plays a tick on consecutive live beats of the same clock (#1278)", () => {
      vi.useFakeTimers();
      const first = { ...RITUAL, filled: 1 };
      const { rerender } = render(
        <WorldPanel clocks={[first]} location={null} tickedClockIds={[first.id]} animateReveal />
      );
      expect(row(first.id).dataset.phase).not.toBe("settled");
      advance(tickDuration());
      expect(row(first.id).dataset.phase).toBe("settled");

      // Next live beat: the clock is still in tickedClockIds, now one stage on.
      const second = { ...RITUAL, filled: 2 };
      rerender(
        <WorldPanel clocks={[second]} location={null} tickedClockIds={[second.id]} animateReveal />
      );
      const r = row(second.id);
      expect(r.dataset.phase).not.toBe("settled");
      expect(r.dataset.filled).toBe("1");
      expect(r.className).toContain("border-[var(--warning)]");
      expect(screen.getByText(RITUAL.name).className).toContain("animate-pulse");
      advance(REVEAL_TIMING.segment);
      expect(r.dataset.filled).toBe("2");
      expect(screen.getByTestId("clock-tick-segment").className).toContain("animate-pixel-fade-in");
      advance(REVEAL_TIMING.settle);
      expect(row(second.id).dataset.phase).toBe("settled");
    });

    it("does not replay a tick when re-rendered at the same stage on consecutive beats", () => {
      vi.useFakeTimers();
      const first = { ...RITUAL, filled: 1 };
      const { rerender } = render(
        <WorldPanel clocks={[first]} location={null} tickedClockIds={[first.id]} animateReveal />
      );
      advance(tickDuration());
      rerender(
        <WorldPanel
          clocks={[{ ...first }]}
          location={null}
          tickedClockIds={[first.id]}
          animateReveal
        />
      );
      expect(row(first.id).dataset.phase).toBe("settled");
      expect(row(first.id).dataset.filled).toBe("1");
      expect(screen.queryByTestId("clock-tick-segment")).not.toBeInTheDocument();
      expect(screen.getByText(RITUAL.name).className).not.toContain("animate-pulse");

      // Ticks to 2 and plays, then paging back to a stage already watched stays settled.
      const second = { ...RITUAL, filled: 2 };
      rerender(
        <WorldPanel clocks={[second]} location={null} tickedClockIds={[second.id]} animateReveal />
      );
      advance(tickDuration());
      rerender(
        <WorldPanel clocks={[first]} location={null} tickedClockIds={[first.id]} animateReveal />
      );
      expect(row(first.id).dataset.phase).toBe("settled");
      rerender(
        <WorldPanel clocks={[second]} location={null} tickedClockIds={[second.id]} animateReveal />
      );
      expect(row(second.id).dataset.phase).toBe("settled");
      expect(row(second.id).dataset.filled).toBe("2");
    });

    it("keeps a ticking row's text at --typo-label", () => {
      const { container } = render(
        <WorldPanel clocks={[RITUAL]} location={null} tickedClockIds={[RITUAL.id]} animateReveal />
      );
      expect(screen.getByText(RITUAL.name).className).toContain("text-[length:var(--typo-label)]");
      expect(screen.getByText(`${RITUAL.filled - 1}/${RITUAL.segments}`).className).toContain(
        "text-[length:var(--typo-label)]"
      );
      for (const el of container.querySelectorAll<HTMLElement>("[class]")) {
        expect(el.className).not.toMatch(/\btext-\[\d+px\]/);
      }
    });
  });

  describe("type floor (#998)", () => {
    const TOKEN = "text-[length:var(--typo-label)]";
    const RAW_PX = /\btext-\[\d+px\]/;

    function expectAtFloor(el: HTMLElement) {
      expect(el.className).toContain(TOKEN);
      expect(el.className).not.toMatch(RAW_PX);
    }

    it("sets the Where line, time, and settled clock rows at --typo-label", () => {
      const critical: ClockSnapshot = { ...RITUAL, filled: RITUAL.segments - 1 };
      const { container } = render(
        <WorldPanel
          clocks={[OIL, critical]}
          location="Docks"
          time={{ day: 1, hour: 6, minute: 0, formatted: "Day 1, 6:00" }}
        />
      );
      expectAtFloor(screen.getByText("Where").closest("span") as HTMLElement);
      expectAtFloor(screen.getByText("Day 1, 6:00"));
      expectAtFloor(screen.getByText("Docks", { exact: false }).closest("div") as HTMLElement);
      expectAtFloor(screen.getByText(OIL.name));
      expectAtFloor(screen.getByText(`${OIL.filled}/${OIL.segments}`));
      expectAtFloor(screen.getByText("◆ one stage left"));
      for (const el of container.querySelectorAll<HTMLElement>("[class]")) {
        expect(el.className).not.toMatch(RAW_PX);
      }
    });

    it("sets the empty-clocks line at --typo-label", () => {
      render(<WorldPanel clocks={[]} location={null} />);
      expectAtFloor(screen.getByText("No clocks running."));
    });
  });
});
