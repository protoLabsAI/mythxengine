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

const PACK = join(
  __dirname,
  "..",
  "..",
  "..",
  "mcp-server",
  "bundled-packs",
  "packs",
  "port-miriam.world.json"
);

function aMonster(): Record<string, unknown> {
  const pack = JSON.parse(readFileSync(PACK, "utf8")) as {
    monsters: Record<string, Record<string, unknown>>;
  };
  return Object.values(pack.monsters)[0];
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
  const worldPacks: IWorldPackManager = {
    get: vi.fn(async () => null),
    save: vi.fn(),
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };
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
    const { ctx } = setup({
      abilities: {
        add: [
          {
            id: "SAN",
            name: "Sanity",
            description: "",
            minValue: 0,
            maxValue: 100,
            defaultValue: 30,
          },
        ],
      },
    });
    const monster = aMonster();

    await expect(
      saveGenerationResultTool.handler(
        { sessionId: "gen", stepId: "step-1", result: { monsters: [monster] } },
        ctx
      )
    ).rejects.toThrow(
      new RegExp(
        `Generated monsters don't fit this world's abilities:\\n- ${monster.id as string}\\.abilities: Missing SAN score`
      )
    );
  });

  it("accepts the same monster in a default-ability world", async () => {
    const { ctx } = setup();
    const output = await saveGenerationResultTool.handler(
      { sessionId: "gen", stepId: "step-1", result: { monsters: [aMonster()] } },
      ctx
    );
    expect(output.generatedIds).toHaveLength(1);
  });
});
