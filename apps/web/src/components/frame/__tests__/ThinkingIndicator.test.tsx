// @vitest-environment jsdom
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThinkingIndicator } from "../ThinkingIndicator";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function litPip(container: HTMLElement): number {
  const pips = Array.from(container.querySelectorAll("[aria-hidden] > span"));
  return pips.findIndex((pip) => !pip.className.includes("opacity-40"));
}

describe("ThinkingIndicator", () => {
  it("announces the wait to assistive tech", () => {
    render(<ThinkingIndicator />);
    expect(screen.getByRole("status").textContent).toContain("THE GM CONSIDERS YOUR MOVE");
  });

  it("reads at the type floor, not below it (#998)", () => {
    render(<ThinkingIndicator />);
    const status = screen.getByRole("status");
    expect(status.className).toContain("text-[length:var(--typo-label)]");
    expect(status.className).not.toMatch(/text-\[\d+px\]/);
  });

  it("keeps moving through a long wait instead of sitting still", () => {
    vi.useFakeTimers();
    const { container } = render(<ThinkingIndicator />);

    const seen = new Set<number>([litPip(container)]);
    for (let i = 0; i < 3; i++) {
      act(() => {
        vi.advanceTimersByTime(220);
      });
      seen.add(litPip(container));
    }

    // Every pip takes a turn — the one thing on screen during a lookup is
    // visibly alive.
    expect(seen.size).toBe(3);
  });

  it("says nothing about the turn itself", () => {
    // It runs on its own clock and takes no turn data, so it has nothing
    // to leak: only the fixed label is ever rendered.
    render(<ThinkingIndicator />);
    expect(screen.getByRole("status").textContent?.replace(/◆/g, "").trim()).toBe(
      "THE GM CONSIDERS YOUR MOVE"
    );
  });
});
