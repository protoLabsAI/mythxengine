/**
 * The frame's stress costs come from the world's stressConfig (#804): the
 * push overlay, the flashback chip and the resist offer price themselves
 * from what projection stamps, so a world that changes a cost must see it.
 */
import { describe, expect, it } from "vitest";
import { BASE_STRESS, FrameStressCostsSchema } from "@mythxengine/types";
import { stressCostsFor } from "../project";

describe("stressCostsFor", () => {
  it("carries the default rules' costs", () => {
    expect(stressCostsFor(BASE_STRESS)).toEqual({
      push: 2,
      pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
      flashback: 2,
      resist: { min: 1, max: 3 },
      newTracker: { current: 0, max: 9 },
    });
  });

  it("carries a world's own costs, bonus dice and tracker", () => {
    const costs = stressCostsFor({
      ...BASE_STRESS,
      maxStress: 6,
      startingStress: 1,
      pushCost: 3,
      pushBonus: "2d4+1",
      flashbackCost: 1,
      resistSeverityCosts: { minor: 2, moderate: 2, severe: 4 },
    });
    expect(costs).toEqual({
      push: 3,
      pushBonus: { expression: "2d4+1", dice: { count: 2, sides: 4, modifier: 1 } },
      flashback: 1,
      resist: { min: 2, max: 4 },
      newTracker: { current: 1, max: 6 },
    });
    expect(FrameStressCostsSchema.parse(costs)).toEqual(costs);
  });

  it("ships a bonus that names an ability without odds", () => {
    const costs = stressCostsFor({ ...BASE_STRESS, pushBonus: "1d6+WIT" });
    expect(costs.pushBonus).toEqual({ expression: "1d6+WIT" });
  });
});
