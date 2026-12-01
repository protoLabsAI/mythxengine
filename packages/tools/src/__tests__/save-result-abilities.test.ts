/**
 * save_generation_result checks generated content against the world's
 * ability set (#780): the per-entity schemas only hold ability ids and
 * records structurally, so this is where a generated monster with an
 * ability the world doesn't have gets caught.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi } from "vitest";
import type { ToolContext, IWorldPackManager, IEventBus, SessionState } from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { saveGenerationResultTool } from "../generation/save-result.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

const PACK = join(
  __dirname,
  "..",
  "..",
  "..",
  "mcp-server",
  "bundled-packs",
  "packs",
  "cold-salvage.world.json"
);

/** The Cold Salvage demo world: its own 0..100 ability set and its monsters. */
function coldSalvage(): {
  rules: { abilities: { replace: Array<Record<string, unknown>> } } & Record<string, unknown>;
  monsters: Record<string, Record<string, unknown>>;
} {
  return JSON.parse(readFileSync(PACK, "utf8"));
}

function aMonster(): Record<string, unknown> {
  return coldSalvage().monsters["monster:hull-crawler"];
}

function setup(seedRules?: unknown) {
  const session = {
    metadata: { id: "gen", name: "gen", createdAt: "", updatedAt: "" },
    rng: { seed: 1, cursor: 0 },
    seq: 0,
    characters: {},
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
    generation: {
      status: "generating",
      worldSeed: { id: "test-world", name: "Test World", rules: seedRules },
      history: [{ id: "step-1", type: "monsters", status: "in_progress" }],
    },
  } as unknown as SessionState;
  const sessions = new Map<string, SessionState>([["gen", session]]);
  const worldPacks: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  };
  return { ctx };
}

describe("save_generation_result ability checks", () => {
  it("fails the step when a generated monster doesn't fit the world's abilities", async () => {
    // Cold Salvage's rules plus one ability its monsters don't score.
    const rules = coldSalvage().rules;
    rules.abilities.replace.push({
      id: "RAD",
      name: "Radiation",
      description: "",
      minValue: 0,
      maxValue: 100,
      defaultValue: 0,
    });
    const { ctx } = setup(rules);
    const monster = aMonster();

    await expect(
      saveGenerationResultTool.handler(
        { sessionId: "gen", stepId: "step-1", result: { monsters: [monster] } },
        ctx
      )
    ).rejects.toThrow(
      new RegExp(
        `Generated monsters don't fit this world's abilities:\\n- ${monster.id as string}\\.abilities: Missing RAD score`
      )
    );
  });

  it("accepts the same monster in its own world", async () => {
    const { ctx } = setup(coldSalvage().rules);
    const output = await saveGenerationResultTool.handler(
      { sessionId: "gen", stepId: "step-1", result: { monsters: [aMonster()] } },
      ctx
    );
    expect(output.generatedIds).toHaveLength(1);
  });
});
