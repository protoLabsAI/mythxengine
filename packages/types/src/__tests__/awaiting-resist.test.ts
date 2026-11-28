/**
 * #1117: a resist offer's stress range mirrors its source of truth,
 * `FrameStressCostsSchema.resist` — non-negative integers with min ≤ max.
 */

import { describe, it, expect } from "vitest";
import { FrameAwaitingSchema } from "../frames.js";

const validResist = {
  kind: "resist" as const,
  decisionId: "d-1",
  actorId: "pc-1",
  severity: "harm",
  stressMin: 1,
  stressMax: 3,
  traumaCertain: false,
};

describe("FrameAwaitingSchema resist", () => {
  it("accepts a valid resist range", () => {
    expect(FrameAwaitingSchema.safeParse(validResist).success).toBe(true);
  });

  it("accepts a resist with stressMin equal to stressMax", () => {
    const result = FrameAwaitingSchema.safeParse({ ...validResist, stressMin: 2, stressMax: 2 });
    expect(result.success).toBe(true);
  });

  it("rejects a negative stressMin", () => {
    const result = FrameAwaitingSchema.safeParse({ ...validResist, stressMin: -1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["stressMin"]);
  });

  it("rejects a negative stressMax", () => {
    const result = FrameAwaitingSchema.safeParse({ ...validResist, stressMin: 0, stressMax: -1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path[0] === "stressMax")).toBe(true);
  });

  it("rejects stressMin greater than stressMax", () => {
    const result = FrameAwaitingSchema.safeParse({ ...validResist, stressMin: 3, stressMax: 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["stressMin"],
        message: "stressMin must not exceed stressMax",
      }),
    ]);
  });

  it("stays strict", () => {
    const result = FrameAwaitingSchema.safeParse({ ...validResist, extra: true });
    expect(result.success).toBe(false);
  });

  it("still discriminates on kind inside the union", () => {
    const result = FrameAwaitingSchema.safeParse(validResist);
    expect(result.success && result.data.kind).toBe("resist");
  });
});

