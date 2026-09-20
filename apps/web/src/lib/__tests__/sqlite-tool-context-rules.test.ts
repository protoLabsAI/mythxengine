/**
 * Web tool contexts play a world by its own rules (#779).
 *
 * Every web route and the frame executor build their ToolContext with
 * createSqliteToolContext(). It used to resolve every session to the
 * default rules, so a pack's `rules` block applied over MCP and was
 * silently ignored here. Storage is a real SQLite file in a temp
 * directory this test owns.
 */

import { afterAll, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { createEmptySession, type Character } from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";
import { rollTestTool } from "@mythxengine/tools";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-web-rules-"));
  return { directory, dbPath: join(directory, "fixture.db") };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));

const { createSqliteToolContext, getSessionManager, getWorldPackManager } =
  await import("@/lib/sqlite-tool-context");

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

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

async function sessionIn(worldPackId: string | undefined, id: string) {
  const state = createEmptySession(id, id);
  state.rng = { seed: 1, cursor: 0 };
  state.worldPackId = worldPackId;
  state.characters = { hero: hero() };
  await getSessionManager().create(state);
}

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
    createSqliteToolContext()
  );

describe("createSqliteToolContext rules", () => {
  it("resolves a session's rules from its world pack", async () => {
    await getWorldPackManager().save("harsh", {
      meta: { id: "harsh", name: "Harsh" },
      rules: HARSH_RULES,
    });
    await sessionIn(undefined, "default-rules");
    await sessionIn("harsh", "pack-rules");

    const withDefaults = await roll("default-rules");
    const withPackRules = await roll("pack-rules");

    // Same seed, same natural: only the rules differ.
    expect(withPackRules.result.roll.natural).toBe(withDefaults.result.roll.natural);
    expect(withDefaults.outcome).toMatch(/success/);
    expect(withPackRules.outcome).toBe("failure");
  });

  it("plays a pack without a rules block by the default rules", async () => {
    await getWorldPackManager().save("plain", { meta: { id: "plain", name: "Plain" } });
    await sessionIn("plain", "plain-rules");
    await sessionIn(undefined, "plain-baseline");

    const plain = await roll("plain-rules");
    const baseline = await roll("plain-baseline");

    expect(plain.outcome).toBe(baseline.outcome);
  });
});
