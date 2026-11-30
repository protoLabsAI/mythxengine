// @vitest-environment jsdom
/**
 * useRevealPhase — the timer state machine behind the clock reveal and the
 * clock tick (#1341). Driven directly with fake timers so every phase step
 * and its timing is pinned, independent of the rows that render it.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  REVEAL_TIMING,
  type RevealMode,
  revealDuration,
  tickDuration,
  useRevealPhase,
} from "../WorldPanel";

interface HookProps {
  filled: number;
  live: boolean;
  mode?: RevealMode;
}

function renderReveal(initial: HookProps) {
  return renderHook(({ filled, live, mode }: HookProps) => useRevealPhase(filled, live, mode), {
    initialProps: initial,
  });
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useRevealPhase — reveal mode", () => {
  it("steps slide → name → doom → fill, fills one segment per step, then settles", () => {
    const { result } = renderReveal({ filled: 3, live: true });
    expect(result.current).toEqual({ phase: "slide", shown: 0, live: true });

    // Each step holds exactly its timing: 1ms short stays put.
    advance(REVEAL_TIMING.slide - 1);
    expect(result.current.phase).toBe("slide");
    advance(1);
    expect(result.current).toEqual({ phase: "name", shown: 0, live: true });

    advance(REVEAL_TIMING.name - 1);
    expect(result.current.phase).toBe("name");
    advance(1);
    expect(result.current).toEqual({ phase: "doom", shown: 0, live: true });

    advance(REVEAL_TIMING.doom - 1);
    expect(result.current.phase).toBe("doom");
    advance(1);
    // The first segment fills as the fill phase opens.
    expect(result.current).toEqual({ phase: "fill", shown: 1, live: true });

    advance(REVEAL_TIMING.segment - 1);
    expect(result.current.shown).toBe(1);
    advance(1);
    expect(result.current).toEqual({ phase: "fill", shown: 2, live: true });

    advance(REVEAL_TIMING.segment);
    expect(result.current).toEqual({ phase: "fill", shown: 3, live: true });

    advance(REVEAL_TIMING.settle - 1);
    expect(result.current.live).toBe(true);
    advance(1);
    expect(result.current).toEqual({ phase: "settled", shown: 3, live: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("settles exactly at revealDuration(filled)", () => {
    const { result } = renderReveal({ filled: 4, live: true });
    advance(revealDuration(4) - 1);
    expect(result.current).toEqual({ phase: "fill", shown: 4, live: true });
    advance(1);
    expect(result.current).toEqual({ phase: "settled", shown: 4, live: false });
  });

  it("a clock with no filled segments still opens the fill phase and settles", () => {
    const { result } = renderReveal({ filled: 0, live: true });
    advance(REVEAL_TIMING.slide + REVEAL_TIMING.name + REVEAL_TIMING.doom);
    expect(result.current).toEqual({ phase: "fill", shown: 0, live: true });
    advance(REVEAL_TIMING.settle);
    expect(result.current).toEqual({ phase: "settled", shown: 0, live: false });
    expect(revealDuration(0)).toBe(
      REVEAL_TIMING.slide + REVEAL_TIMING.name + REVEAL_TIMING.doom + REVEAL_TIMING.settle
    );
  });
});

describe("useRevealPhase — tick mode", () => {
  it("opens on fill at filled - 1, adds the new segment after one step, then settles", () => {
    const { result } = renderReveal({ filled: 3, live: true, mode: "tick" });
    expect(result.current).toEqual({ phase: "fill", shown: 2, live: true });

    advance(REVEAL_TIMING.segment - 1);
    expect(result.current.shown).toBe(2);
    advance(1);
    expect(result.current).toEqual({ phase: "fill", shown: 3, live: true });

    advance(REVEAL_TIMING.settle - 1);
    expect(result.current.live).toBe(true);
    advance(1);
    expect(result.current).toEqual({ phase: "settled", shown: 3, live: false });
    expect(tickDuration()).toBe(REVEAL_TIMING.segment + REVEAL_TIMING.settle);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never shows a negative count when the clock ticks from zero", () => {
    const { result } = renderReveal({ filled: 0, live: true, mode: "tick" });
    expect(result.current).toEqual({ phase: "fill", shown: 0, live: true });
    advance(tickDuration());
    expect(result.current).toEqual({ phase: "settled", shown: 0, live: false });
  });

  it("never walks the slide/name/doom phases", () => {
    const { result } = renderReveal({ filled: 2, live: true, mode: "tick" });
    const seen = new Set<string>([result.current.phase]);
    for (let t = 0; t < tickDuration(); t += 10) {
      advance(10);
      seen.add(result.current.phase);
    }
    expect([...seen].sort()).toEqual(["fill", "settled"]);
  });
});

describe("useRevealPhase — live=false", () => {
  it.each<RevealMode>(["reveal", "tick"])(
    "%s mode renders the final state at once and schedules no timers",
    (mode) => {
      const { result } = renderReveal({ filled: 3, live: false, mode });
      expect(result.current).toEqual({ phase: "settled", shown: 3, live: false });
      expect(vi.getTimerCount()).toBe(0);

      advance(revealDuration(3));
      expect(result.current).toEqual({ phase: "settled", shown: 3, live: false });
    }
  );

  it("live turning false mid-reveal settles at once, cancels its timers, and never replays", () => {
    const { result, rerender } = renderReveal({ filled: 3, live: true });
    advance(REVEAL_TIMING.slide);
    expect(result.current.phase).toBe("name");
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    rerender({ filled: 3, live: false });
    expect(result.current).toEqual({ phase: "settled", shown: 3, live: false });
    expect(vi.getTimerCount()).toBe(0);

    // `live` is decided at mount: turning it back on does not restart the piece.
    rerender({ filled: 3, live: true });
    expect(result.current).toEqual({ phase: "settled", shown: 3, live: false });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("useRevealPhase — filled changes mid-sequence", () => {
  it("reveal counts up to the mounted count, then the settled row tracks the new one", () => {
    const { result, rerender } = renderReveal({ filled: 2, live: true });
    advance(REVEAL_TIMING.slide + REVEAL_TIMING.name);
    expect(result.current.phase).toBe("doom");

    // A later snapshot advances the clock while the reveal is still playing.
    rerender({ filled: 4, live: true });
    // The sequence neither restarts nor re-times.
    expect(result.current).toEqual({ phase: "doom", shown: 0, live: true });

    advance(REVEAL_TIMING.doom + REVEAL_TIMING.segment);
    expect(result.current).toEqual({ phase: "fill", shown: 2, live: true });
    // No third segment: the reveal only counts to the count it mounted with.
    advance(REVEAL_TIMING.segment);
    expect(result.current.shown).toBe(2);

    // Settles at the mounted count's duration, then shows the live snapshot.
    const elapsed =
      REVEAL_TIMING.slide + REVEAL_TIMING.name + REVEAL_TIMING.doom + 2 * REVEAL_TIMING.segment;
    advance(revealDuration(2) - elapsed - 1);
    expect(result.current.live).toBe(true);
    advance(1);
    expect(result.current).toEqual({ phase: "settled", shown: 4, live: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("tick keeps the mounted target mid-tick, then settles onto the new count", () => {
    const { result, rerender } = renderReveal({ filled: 2, live: true, mode: "tick" });
    expect(result.current.shown).toBe(1);

    rerender({ filled: 3, live: true, mode: "tick" });
    expect(result.current).toEqual({ phase: "fill", shown: 1, live: true });

    advance(REVEAL_TIMING.segment);
    expect(result.current).toEqual({ phase: "fill", shown: 2, live: true });

    advance(REVEAL_TIMING.settle);
    expect(result.current).toEqual({ phase: "settled", shown: 3, live: false });
  });

  it("a settled row follows later changes of filled", () => {
    const { result, rerender } = renderReveal({ filled: 1, live: false });
    rerender({ filled: 2, live: false });
    expect(result.current).toEqual({ phase: "settled", shown: 2, live: false });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("useRevealPhase — unmount", () => {
  it.each<RevealMode>(["reveal", "tick"])(
    "%s mode clears every pending timer on unmount — no state update after",
    (mode) => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const { result, unmount } = renderReveal({ filled: 3, live: true, mode });
      advance(REVEAL_TIMING.segment - 1);
      expect(result.current.live).toBe(true);
      expect(vi.getTimerCount()).toBeGreaterThan(0);

      const snapshot = result.current;
      unmount();
      expect(vi.getTimerCount()).toBe(0);

      advance(revealDuration(3));
      expect(result.current).toBe(snapshot);
      expect(errors).not.toHaveBeenCalled();
    }
  );
});
