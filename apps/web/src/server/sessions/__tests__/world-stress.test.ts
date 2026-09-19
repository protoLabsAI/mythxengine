/**
 * Web-created characters start stress from their world's rules (#784),
 * not a literal 0 of 9.
 */

import { describe, it, expect } from "vitest";
import { newStressTracker } from "../world-stress";

describe("newStressTracker", () => {
  it("starts from a penalty world's stressConfig", () => {
    expect(
      newStressTracker({
        mechanics: {
          stressConfig: { model: "penalty", startingStress: 2, startingMinimum: 2, maxStress: 20 },
        },
      })
    ).toEqual({ current: 2, max: 20, minimum: 2 });
  });

  it("starts at 0 of 9 in the default world", () => {
    expect(newStressTracker(undefined)).toEqual({ current: 0, max: 9 });
  });
});
