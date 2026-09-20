/**
 * The active tool list honours the world's FitD switches (#815): a world
 * without stress spends refuses push_roll, resist_consequence and flashback,
 * so it isn't offered them at all.
 */

import { describe, it, expect } from "vitest";
import type { ToolSet } from "ai";
import {
  getActiveToolDefinitions,
  getActiveToolNames,
  getActiveTools,
  getToolDefinitionsForPhases,
  type GamePhase,
} from "../active-tools";

const STRESS_SPEND = ["push_roll", "resist_consequence", "flashback"];
const PHASES: GamePhase[] = ["exploration", "combat", "dialogue"];

describe("active tools and stress spends", () => {
  it.each(PHASES)("keeps the stress-spend tools in %s by default", (phase) => {
    // Every gameplay phase offers a push and a resist; dialogue has no flashback
    expect(getActiveToolNames(phase)).toEqual(
      expect.arrayContaining(["push_roll", "resist_consequence"])
    );
    expect(getActiveToolNames(phase, { stressSpends: true })).toEqual(getActiveToolNames(phase));
  });

  it.each(PHASES)("drops them in %s when the world has no stress spends", (phase) => {
    const names = getActiveToolNames(phase, { stressSpends: false });
    for (const tool of STRESS_SPEND) expect(names).not.toContain(tool);
    // Everything else is untouched
    expect(names).toEqual(getActiveToolNames(phase).filter((name) => !STRESS_SPEND.includes(name)));
  });

  it("applies to every selector", () => {
    const definitions = [...STRESS_SPEND, "roll_test"].map((name) => ({ name }));
    const world = { stressSpends: false };

    expect(getActiveToolDefinitions(definitions, "combat", world)).toEqual([{ name: "roll_test" }]);
    expect(getToolDefinitionsForPhases(definitions, ["exploration", "combat"], world)).toEqual([
      { name: "roll_test" },
    ]);
    const toolSet = Object.fromEntries(
      definitions.map(({ name }) => [name, {}])
    ) as unknown as ToolSet;
    expect(Object.keys(getActiveTools(toolSet, "combat", world))).toEqual(["roll_test"]);
    expect(Object.keys(getActiveTools(toolSet, "combat")).sort()).toEqual(
      [...STRESS_SPEND, "roll_test"].sort()
    );
  });
});
