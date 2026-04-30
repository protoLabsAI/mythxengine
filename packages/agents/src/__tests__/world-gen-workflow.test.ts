/**
 * Smoke tests for the deterministic world-gen workflow.
 *
 * These verify the graph compiles and tier counts are wired for factions.
 * They don't require an LLM — full end-to-end generation is verified
 * manually against a live dev server.
 */

import { describe, it, expect } from "vitest";
import { TIER_COUNTS } from "../graph/world-gen-state.js";
import { createWorldGenWorkflow } from "../graph/world-gen-workflow.js";

describe("world-gen workflow", () => {
  it("compiles without error", () => {
    const workflow = createWorldGenWorkflow();
    expect(workflow).toBeDefined();
    expect(typeof workflow.invoke).toBe("function");
    expect(typeof workflow.stream).toBe("function");
  });

  it("includes faction counts at every tier", () => {
    expect(TIER_COUNTS.small.factions).toBeGreaterThan(0);
    expect(TIER_COUNTS.medium.factions).toBeGreaterThan(0);
    expect(TIER_COUNTS.large.factions).toBeGreaterThan(0);
    // Counts should scale up with tier
    expect(TIER_COUNTS.medium.factions).toBeGreaterThanOrEqual(TIER_COUNTS.small.factions);
    expect(TIER_COUNTS.large.factions).toBeGreaterThanOrEqual(TIER_COUNTS.medium.factions);
  });
});
