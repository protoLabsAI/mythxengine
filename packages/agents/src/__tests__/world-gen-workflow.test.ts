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

  // Tier counts are a deterministic contract — assert exact values so
  // accidental drift fails the test (CodeRabbit feedback on PR #244).
  it("has exact faction counts: small=2, medium=3, large=5", () => {
    expect(TIER_COUNTS.small.factions).toBe(2);
    expect(TIER_COUNTS.medium.factions).toBe(3);
    expect(TIER_COUNTS.large.factions).toBe(5);
  });
});
