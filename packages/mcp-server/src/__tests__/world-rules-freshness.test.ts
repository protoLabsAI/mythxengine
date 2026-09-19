/**
 * World rules stay fresh across processes (#793, #779)
 *
 * The MCP server and the web app share one SQLite database. Two
 * connections to one file stand in for the two processes: a world's
 * `rules` block changed through one must reach `roll_test` through the
 * other on the next call, with no restart.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Character, SessionState, ToolContext } from "@mythxengine/types";
import { createEmptySession } from "@mythxengine/types";
import {
  createDatabase,
  initializeSchema,
  SqliteSessionManager,
  SqliteWorldPackManager,
  type Database,
} from "@mythxengine/storage";
import { createWorldRulesResolver, rollTestTool } from "@mythxengine/tools";

const PACK_ID = "d100-horror";

/** Success needs a margin of 100 — every roll short of a natural 20 fails. */
const HARSH_RULES = {
  mechanics: { outcomeThresholds: { criticalSuccess: 200, success: 100, partial: 99 } },
};

function hero(): Character {
  return {
    id: "hero",
    name: "Hero",
    archetypeId: "test",
    hp: { current: 10, max: 10 },
    abilities: { STR: 2, AGI: 1, WIT: 0, CON: 1 },
    skills: [{ id: "athletics", name: "athletics", ability: "STR", bonus: 2, description: "" }],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    conditions: [],
    flags: [],
    personality: [],
    background: "",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
  };
}

function session(id: string): SessionState {
  const state = createEmptySession(id, id);
  state.rng = { seed: 1, cursor: 0 };
  state.worldPackId = PACK_ID;
  state.characters = { hero: hero() };
  return state;
}

describe("world rules freshness", () => {
  let dir: string;
  let mcpDb: Database;
  let webDb: Database;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rules-freshness-"));
    const path = join(dir, "mythx.db");
    mcpDb = createDatabase(path);
    initializeSchema(mcpDb);
    webDb = createDatabase(path);
  });

  afterEach(() => {
    mcpDb.close();
    webDb.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("a rules change written by another process reaches the next roll_test", async () => {
    const mcpPacks = new SqliteWorldPackManager(mcpDb);
    const webPacks = new SqliteWorldPackManager(webDb);
    const sessions = new SqliteSessionManager(mcpDb);
    await sessions.create(session("before"));
    await sessions.create(session("after"));

    const ctx: ToolContext = {
      sessions,
      worldPacks: mcpPacks,
      getRules: createWorldRulesResolver(mcpPacks),
      eventBus: { publish: () => {}, subscribe: () => () => {}, psubscribe: () => () => {} },
    };
    const roll = (sessionId: string) =>
      rollTestTool.handler(
        {
          sessionId,
          characterId: "hero",
          skill: "athletics",
          difficulty: "easy",
          position: "risky",
          effectLevel: "standard",
        },
        ctx
      );

    await mcpPacks.save(PACK_ID, { meta: { id: PACK_ID, name: "Horror" } });
    const before = await roll("before");

    // The other process tightens the rules. Both sessions share a seed, so
    // the second roll has the same natural; only the rules differ.
    await webPacks.save(PACK_ID, { meta: { id: PACK_ID, name: "Horror" }, rules: HARSH_RULES });
    const after = await roll("after");

    expect(after.result.roll.natural).toBe(before.result.roll.natural);
    expect(before.result.roll.natural).not.toBe(20);
    expect(before.outcome).toMatch(/success/);
    expect(after.outcome).toBe("failure");
  });

  it("serves a cached pack until another process changes or deletes it", async () => {
    const mcpPacks = new SqliteWorldPackManager(mcpDb);
    const webPacks = new SqliteWorldPackManager(webDb);

    await webPacks.save(PACK_ID, { meta: { id: PACK_ID, name: "Version 1" } });
    const first = await mcpPacks.get(PACK_ID);
    expect(await mcpPacks.get(PACK_ID)).toBe(first);

    await webPacks.save(PACK_ID, { meta: { id: PACK_ID, name: "Version 2" } });
    expect((await mcpPacks.get(PACK_ID))?.meta.name).toBe("Version 2");

    await webPacks.delete(PACK_ID);
    expect(await mcpPacks.get(PACK_ID)).toBeNull();
  });
});
