// @vitest-environment jsdom
/**
 * ConsequenceLines — every line an outcome beat's resolution adds to the reel.
 */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameClockTick } from "@mythxengine/types";
import { ConsequenceLines } from "../ConsequenceLines";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function tick(input: Partial<FrameClockTick> & Pick<FrameClockTick, "clockId">): FrameClockTick {
  return { name: "The Watch", hidden: false, reachedDoom: false, ...input };
}

describe("ConsequenceLines", () => {
  it("one resolution ticking the same clock twice draws two lines with no duplicate-key warning (#1337)", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(
      <ConsequenceLines
        resolution={{
          clocksTicked: [
            tick({ clockId: "clock-watch", previousStage: 1, currentStage: 2, totalStages: 4 }),
            tick({ clockId: "clock-watch", previousStage: 2, currentStage: 3, totalStages: 4 }),
          ],
        }}
      />
    );
    const lines = container.querySelectorAll('[data-reel-line="clock-tick"]');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveTextContent("The Watch 2/4");
    expect(lines[1]).toHaveTextContent("The Watch 3/4");
    const keyWarnings = errorSpy.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === "string" && arg.includes("same key"))
    );
    expect(keyWarnings).toHaveLength(0);
  });
});
