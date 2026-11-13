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

// The long tail dropped from the per-step hot set in #907 lever 2. Each is
// still reachable (world reads via quick_research / batch_lookup, guidance and
// playbooks via load_skill) but must never ride in a gameplay phase's tool
// block, which the Anthropic cache pays for on every step of every turn.
const DROPPED_FROM_HOT_SET = [
  "generate_encounter",
  "generate_portrait",
  "upgrade_inventory",
  "recover_stress",
  "flashback",
  "get_ai_player_context",
  "submit_ai_player_action",
  "sell_item",
  "add_npc",
];

describe("gameplay hot set (#907 L2)", () => {
  // ~25 names per gameplay phase (20–30). The exploration set used to be ~50
  // tools / ~12.3K tokens of JSON schema, ~57% of the cached prefix.
  it.each([
    ["exploration", 28],
    ["combat", 27],
  ] as const)("keeps %s to a %d-name hot set in 20..30", (phase, expected) => {
    const names = getActiveToolNames(phase);
    expect(names).toHaveLength(expected);
    expect(names.length).toBeGreaterThanOrEqual(20);
    expect(names.length).toBeLessThanOrEqual(30);
    // No name appears twice — a duplicate would both mislead the count and
    // bloat the serialized tool block.
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(["exploration", "combat"] as const)("drops the #907 long tail from %s", (phase) => {
    const names = getActiveToolNames(phase);
    for (const tool of DROPPED_FROM_HOT_SET) expect(names).not.toContain(tool);
  });

  it.each(["exploration", "combat"] as const)("keeps the escape hatches in %s", (phase) => {
    // A dropped capability stays reachable through these: world reads via the
    // lookup pair, guidance/playbooks via load_skill.
    expect(getActiveToolNames(phase)).toEqual(
      expect.arrayContaining(["quick_research", "batch_lookup", "load_skill"])
    );
  });

  it.each(PHASES)("keeps the director state-tracking tools the system prompt instructs in %s", (phase) => {
    // The system prompt instructs calling these after each beat
    // (update_companion_state after loyalty/mood shifts; update_pacing_state
    // in the pacing slab). Dropping either from the hot set makes the
    // instruction dead text or a tool-call error at runtime — the #907
    // regression this asserts against.
    expect(getActiveToolNames(phase)).toEqual(
      expect.arrayContaining(["update_companion_state", "update_pacing_state"])
    );
  });

  it("keeps the load-bearing phase tools the frame prompt instructs", () => {
    expect(getActiveToolNames("exploration")).toEqual(
      expect.arrayContaining([
        "start_combat",
        "start_dialogue",
        "browse_shop",
        "take_rest",
        "set_party_location",
        "advance_time",
        "tick_clock",
        "reveal_clock",
      ])
    );
    expect(getActiveToolNames("combat")).toEqual(
      expect.arrayContaining([
        "start_combat",
        "roll_initiative",
        "attack",
        "apply_damage",
        "next_turn",
        "end_combat",
        "get_combat_state",
      ])
    );
  });
});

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
    // Use the stress spends the combat hot set actually offers — flashback is
    // dropped from every gameplay phase (#907 L2), so it is filtered by phase
    // membership, not the stressSpends switch this test exercises.
    const COMBAT_SPENDS = ["push_roll", "resist_consequence"];
    const definitions = [...COMBAT_SPENDS, "roll_test"].map((name) => ({ name }));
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
      [...COMBAT_SPENDS, "roll_test"].sort()
    );
  });
});
