// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createNativeShutdownDeadline } from "../shutdown";
afterEach(() => vi.useRealTimers());
describe("native shutdown deadline", () => {
  it("is idempotent and forces a stuck cleanup once", () => {
    vi.useFakeTimers();
    const force = vi.fn();
    const deadline = createNativeShutdownDeadline(force);
    expect(deadline.begin()).toBe(true);
    expect(deadline.begin()).toBe(false);
    vi.advanceTimersByTime(4_999);
    expect(force).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(force).toHaveBeenCalledTimes(1);
  });
  it("cancels the deadline only on actual completion", () => {
    vi.useFakeTimers();
    const force = vi.fn();
    const deadline = createNativeShutdownDeadline(force);
    deadline.begin();
    deadline.complete();
    vi.advanceTimersByTime(5_000);
    expect(force).not.toHaveBeenCalled();
    expect(deadline.begin()).toBe(false);
  });
});
