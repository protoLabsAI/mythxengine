import { describe, it, expect } from "vitest";
import { FrameResolutionSchema } from "@mythxengine/types";
import { frameRollTotal } from "../roll-total";

describe("frameRollTotal (#1289)", () => {
  it("keeps a non-negative total as rolled", () => {
    expect(frameRollTotal(0)).toBe(0);
    expect(frameRollTotal(17)).toBe(17);
  });

  it("floors a total a penalty took below zero, so the frame still parses", () => {
    // A natural 1 at -2 totals -1 in the engine; the margin keeps the real distance.
    const total = frameRollTotal(1 - 2);
    expect(total).toBe(0);
    const parsed = FrameResolutionSchema.safeParse({
      tier: "critical_failure",
      summary: "Rook fumbles the rope",
      roll: { natural: 1, total, margin: -15 },
    });
    expect(parsed.success).toBe(true);
  });
});
