/**
 * Smoke tests for the deterministic world-gen workflow.
 *
 * These verify the graph compiles and the seed-time targets are
 * wired for every domain. They don't require an LLM — full end-to-end
 * generation is verified manually against a live dev server.
 */

import { describe, it, expect } from "vitest";
import { SEED_TARGETS } from "../graph/world-gen-state.js";
import { createWorldGenWorkflow } from "../graph/world-gen-workflow.js";

describe("world-gen workflow", () => {
  it("compiles without error", () => {
    const workflow = createWorldGenWorkflow();
    expect(workflow).toBeDefined();
    expect(typeof workflow.invoke).toBe("function");
    expect(typeof workflow.stream).toBe("function");
  });

  // Seed-time targets are the only place tier counts are read since the
  // seed-manifest refactor — wave-1/wave-2 generators take their counts
  // from manifest length. These tests pin the contract that feeds the
  // seed prompt.
  it("has exact faction targets: small=2, medium=3, large=5", () => {
    expect(SEED_TARGETS.small.factions).toBe(2);
    expect(SEED_TARGETS.medium.factions).toBe(3);
    expect(SEED_TARGETS.large.factions).toBe(5);
  });

  it("covers all 9 domains at every tier", () => {
    const domains = [
      "archetypes",
      "locations",
      "npcs",
      "monsters",
      "items",
      "encounters",
      "factions",
      "situations",
      "arcs",
    ] as const;

    for (const tier of ["small", "medium", "large"] as const) {
      for (const domain of domains) {
        expect(SEED_TARGETS[tier][domain]).toBeGreaterThan(0);
      }
    }
  });
});
