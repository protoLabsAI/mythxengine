// @vitest-environment jsdom
/**
 * useProgressiveReveal's skip path (#1261 review): `skip()` jumps the
 * typewriter to the end — the full text is visible and the reveal is done.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProgressiveReveal } from "../useProgressiveReveal";

const TEXT = "Black water finds the second step, and then the third.";

beforeEach(() => {
  vi.useFakeTimers();
  // GlyphKit's useReducedMotion reads matchMedia, which jsdom lacks. Report
  // no preference, so the reveal animates.
  vi.stubGlobal(
    "matchMedia",
    (): MediaQueryList =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useProgressiveReveal skip()", () => {
  it("reveals the full text and marks the reveal done", () => {
    const { result } = renderHook(() => useProgressiveReveal(TEXT));

    // One interval tick in: partway through, not done.
    act(() => {
      vi.advanceTimersByTime(24);
    });
    expect(result.current.visible.length).toBeLessThan(TEXT.length);
    expect(result.current.done).toBe(false);

    act(() => result.current.skip());

    expect(result.current.visible).toBe(TEXT);
    expect(result.current.done).toBe(true);
  });
});
