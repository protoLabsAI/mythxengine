/**
 * The active tool list honours the world's FitD switches (#815): a world
 * without stress spends refuses push_roll, resist_consequence and flashback,
 * so it isn't offered them at all.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ToolSet } from "ai";
import { allSharedTools } from "@mythxengine/tools";
import {
  getActiveToolDefinitions,
  getActiveToolNames,
  getActiveTools,
  getToolDefinitionsForPhases,
  type GamePhase,
} from "../active-tools";
import { BOOKKEEPING_TOOLS } from "../../server/gm-turn/bookkeep";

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
  "get_ai_player_context",
  "submit_ai_player_action",
  "add_npc",
];

// The tools that must stay in CORE — in every gameplay phase — so the
// instructions and escape hatches that reference them never become dead text
// or a tool-call error at runtime. quick_research / batch_lookup are the world
// escape hatch for every dropped get_* read; get_character is the per-character
// read br-evr (#928) continues from; load_skill satisfies requireSkill gate
// denials in the same loop; update_pacing_state is instructed every beat.
const CORE_MEMBERS = [
  "quick_research",
  "batch_lookup",
  "get_character",
  "load_skill",
  "update_pacing_state",
];

describe("gameplay hot set (#907 L2)", () => {
  // ~25-30 names per gameplay phase. The exploration set used to be ~50
  // tools / ~12.3K tokens of JSON schema, ~57% of the cached prefix. The FitD
  // stress meta (flashback, adjust_stress, recover_stress) was restored in
  // #929 as core mechanics, which takes exploration to 32.
  it.each([
    ["exploration", 32],
    ["combat", 29],
    ["dialogue", 29],
  ] as const)("keeps %s to a %d-name hot set", (phase, expected) => {
    const names = getActiveToolNames(phase);
    expect(names).toHaveLength(expected);
    expect(names.length).toBeGreaterThanOrEqual(20);
    expect(names.length).toBeLessThanOrEqual(32);
    // No name appears twice — a duplicate would both mislead the count and
    // bloat the serialized tool block.
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(PHASES)("drops the #907 long tail from %s", (phase) => {
    const names = getActiveToolNames(phase);
    for (const tool of DROPPED_FROM_HOT_SET) expect(names).not.toContain(tool);
  });

  it.each(PHASES)("keeps the CORE members in %s", (phase) => {
    expect(getActiveToolNames(phase)).toEqual(expect.arrayContaining(CORE_MEMBERS));
  });

  it("keeps sell_item in exploration and dialogue but not combat", () => {
    // The shop offers a sell action; without sell_item in the phase a player's
    // sell can't resolve (engine-flows.md routes it). Combat has no shop.
    expect(getActiveToolNames("exploration")).toContain("sell_item");
    expect(getActiveToolNames("dialogue")).toContain("sell_item");
    expect(getActiveToolNames("combat")).not.toContain("sell_item");
  });

  it.each(["exploration", "combat"] as const)("keeps the escape hatches in %s", (phase) => {
    // A dropped capability stays reachable through these: world reads via the
    // lookup pair, guidance/playbooks via load_skill.
    expect(getActiveToolNames(phase)).toEqual(
      expect.arrayContaining(["quick_research", "batch_lookup", "load_skill"])
    );
  });

  it.each(PHASES)("keeps the director state-tracking tools in %s", (phase) => {
    // update_companion_state: the companion-state slab instructs calling it
    // when a loyalty trigger fires or loyalty/opinions shift, and RESOLVE
    // offers it. update_pacing_state: a bookkeeping tool RESOLVE never offers,
    // but BOOKKEEP selects its tools from the definitions registered from this
    // active set, so dropping it here means pacing is never recorded — the
    // #907 regression this asserts against.
    expect(getActiveToolNames(phase)).toEqual(
      expect.arrayContaining(["update_companion_state", "update_pacing_state"])
    );
  });

  it("registers every bookkeeping tool for the frame turn's phases", () => {
    // BOOKKEEP offers only BOOKKEEPING_TOOLS among the definitions the
    // executor registers via getToolDefinitionsForPhases(exploration, combat).
    const registered = getToolDefinitionsForPhases(
      [...BOOKKEEPING_TOOLS].map((name) => ({ name })),
      ["exploration", "combat"]
    ).map((definition) => definition.name);
    expect(registered).toEqual([...BOOKKEEPING_TOOLS]);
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
    // Every gameplay phase offers the FitD stress meta: the spends (push,
    // resist, flashback — the frame's flashback chip, #893) and the overflow
    // path adjust_stress that roll results name. recover_stress is downtime,
    // so exploration only.
    expect(getActiveToolNames(phase)).toEqual(
      expect.arrayContaining([...STRESS_SPEND, "adjust_stress"])
    );
    expect(getActiveToolNames(phase).includes("recover_stress")).toBe(phase === "exploration");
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

describe("frame prompt / tool-set agreement (#907 L2)", () => {
  // The frame GM prompt and the two runtime playbooks it can load must never
  // instruct a tool that is not advertised in the phase where the instruction
  // applies — a `tool` named in the prose but absent from CORE ∪ the phase set
  // is dead text (best case) or a NoSuchTool error (worst). This greps the
  // backticked tool names out of the imported prompt strings and holds each to
  // the real sets.
  const PROMPTS_SRC = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../../../packages/prompts/src"
  );
  const DOCS: Record<string, string> = {
    "frame/gm.md": readFileSync(resolve(PROMPTS_SRC, "raw/frame/gm.md"), "utf-8"),
    "engine-flows.md": readFileSync(resolve(PROMPTS_SRC, "skills/engine-flows.md"), "utf-8"),
    "image-generation.md": readFileSync(
      resolve(PROMPTS_SRC, "skills/image-generation.md"),
      "utf-8"
    ),
  };

  // Every tool name the shared registry ships — the universe a backticked
  // token must belong to before we hold it to the active sets. A backticked
  // token that is NOT a real tool (a GM move like `tick_clock`'s siblings, a
  // field name, a config path) is ignored.
  const TOOL_UNIVERSE = new Set(allSharedTools.map((tool) => tool.name));

  // CORE ∪ every gameplay phase set — what a gameplay-doc instruction may name.
  const ALLOWED = new Set(
    (["exploration", "combat", "dialogue"] as const).flatMap((phase) => getActiveToolNames(phase))
  );

  // Tools named only to tell the GM NOT to call them (session/world already
  // loaded) or that enemies are inline (no create_character). These are
  // allowed to appear even though they are not in any gameplay phase set.
  const NEGATIVE_ALLOWLIST = new Set(["load_session", "load_world_summary", "create_character"]);

  const backtickedTools = (markdown: string): string[] => {
    const found = new Set<string>();
    for (const match of markdown.matchAll(/`([a-z][a-z0-9_]*)`/g)) {
      if (TOOL_UNIVERSE.has(match[1])) found.add(match[1]);
    }
    return [...found];
  };

  it.each(Object.keys(DOCS))("every backticked tool in %s is in CORE ∪ a phase set", (doc) => {
    const offenders = backtickedTools(DOCS[doc]).filter(
      (name) => !ALLOWED.has(name) && !NEGATIVE_ALLOWLIST.has(name)
    );
    expect(offenders).toEqual([]);
  });

  it("actually finds tools to check (guards against a silently-empty grep)", () => {
    // If the regex or the path broke, the agreement test above would pass
    // vacuously. gm.md names at least the combat core.
    expect(backtickedTools(DOCS["frame/gm.md"])).toEqual(
      expect.arrayContaining(["roll_test", "attack", "end_combat"])
    );
  });
});
