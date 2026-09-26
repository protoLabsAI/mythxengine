/**
 * The world-builder plugin's session hooks read sessions from mythx.db (#813)
 *
 * The PreCompact hook saves a checkpoint of the latest session, SessionStart
 * turns it into a restore message, and SessionEnd appends a summary line to
 * the session history. They used to look for `*.session.json` files, which
 * no longer exist, so they silently did nothing. They now read the latest
 * session from `$RPG_MCP_DATA_DIR/mythx.db` with node:sqlite.
 *
 * Runs the real hook scripts against a data dir that holds only a mythx.db
 * written by @mythxengine/storage.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createEmptySession, type Character, type SessionState } from "@mythxengine/types";
import { closeSqliteConnections, getDb, SqliteSessionManager } from "@mythxengine/storage";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
// plugins/world-builder here; world-builder/ at the root of the public export.
const PLUGIN_DIR =
  [join(REPO_ROOT, "plugins/world-builder"), join(REPO_ROOT, "world-builder")].find((dir) =>
    existsSync(dir)
  ) ?? join(REPO_ROOT, "plugins/world-builder");

function dirs() {
  return {
    rpgData: mkdtempSync(join(tmpdir(), "mythx-hooks-data-")),
    pluginData: mkdtempSync(join(tmpdir(), "mythx-hooks-plugin-data-")),
  };
}

function runHook(
  script: string,
  { rpgData, pluginData }: { rpgData: string; pluginData: string },
  event?: string
): string {
  return execFileSync("bash", [join(PLUGIN_DIR, "hooks", script)], {
    env: {
      ...process.env,
      RPG_MCP_DATA_DIR: rpgData,
      CLAUDE_PLUGIN_DATA: pluginData,
      CLAUDE_PLUGIN_ROOT: PLUGIN_DIR,
    },
    input: event ? JSON.stringify({ hook_event_name: event }) : "",
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function mara(): Character {
  return {
    id: "mara",
    name: "Mara Vell",
    archetypeId: "salvager",
    hp: { current: 7, max: 12 },
    abilities: { STR: 1, AGI: 2, WIT: 1, CON: 0 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    conditions: [
      {
        id: "bleeding",
        name: "Bleeding",
        description: "",
        duration: 2,
        effects: [],
        stackable: false,
      },
    ],
    flags: [],
    personality: [],
    background: "",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    stress: { current: 3, max: 9 },
  };
}

function saltRoad(): SessionState {
  const s = createEmptySession("salt-road", "The Salt Road");
  s.worldPackId = "cold-salvage";
  s.currentLocationId = "dock-7";
  s.characters = { mara: mara() };
  s.activeClocks = [
    {
      clockId: "hull",
      situationId: "breach",
      name: "Hull Breach",
      doom: "decompression",
      currentStage: 1,
      totalStages: 4,
      paused: false,
      playerVisible: true,
      startedAt: s.gameTime,
      stages: [],
    },
  ];
  s.deadlines = [
    {
      id: "air",
      name: "Air runs out",
      description: "The scrubbers fail",
      expiresAt: { day: 2, hour: 6, minute: 5 },
      warnOnApproach: true,
    },
  ];
  s.notes = [{ id: "n1", timestamp: "2026-09-26T00:00:00Z", content: "Docked", tags: [] }];
  return s;
}

afterEach(() => closeSqliteConnections());

describe("world-builder session hooks", () => {
  it("checkpoint and restore the most recently updated session in mythx.db", async () => {
    const d = dirs();
    const sessions = new SqliteSessionManager(getDb(join(d.rpgData, "mythx.db")));
    await sessions.create(createEmptySession("older", "Older Session"));
    await sessions.create(saltRoad());
    // Nothing but the database (and its WAL files) in the data dir.
    expect(readdirSync(d.rpgData).every((f) => f.startsWith("mythx.db"))).toBe(true);

    runHook("pre-compact-save-state.sh", d);
    const checkpoint = JSON.parse(readFileSync(join(d.pluginData, "session-state.json"), "utf8"));
    expect(checkpoint.session).toMatchObject({
      sessionId: "salt-road",
      location: "dock-7",
      characters: [{ name: "Mara Vell", hp: 7, maxHp: 12, stress: 3, conditions: ["Bleeding"] }],
      activeClocks: [{ name: "Hull Breach", stage: 2, totalStages: 4 }],
    });

    const restore = runHook("session-context.sh", d, "SessionStart");
    expect(restore).toContain("**The Salt Road** (ID: `salt-road`)");
    expect(restore).toContain("Mara Vell: HP 7/12 | Stress 3/9 | Conditions: Bleeding");
    expect(restore).toContain("Hull Breach: stage 2/4 → decompression");
    expect(restore).toContain("Air runs out: The scrubbers fail (expires Day 2, 6:05)");
  });

  it("append the latest session to the history on SessionEnd, with the server's connection closed", async () => {
    const d = dirs();
    const sessions = new SqliteSessionManager(getDb(join(d.rpgData, "mythx.db")));
    await sessions.create(saltRoad());
    await sessions.create(createEmptySession("older", "Older Session"));
    const older = await sessions.get("older");
    older!.flags.push("touched");
    await sessions.save(older!);
    closeSqliteConnections();

    runHook("session-context.sh", d, "SessionEnd");
    const lines = readFileSync(join(d.pluginData, "session-history.jsonl"), "utf8")
      .trim()
      .split("\n");
    expect(lines.map((l) => JSON.parse(l))).toEqual([
      expect.objectContaining({ sessionId: "older", name: "Older Session", flagCount: 1 }),
    ]);
  });

  it("stay quiet without a database", () => {
    const d = dirs();
    runHook("pre-compact-save-state.sh", d);
    const checkpoint = JSON.parse(readFileSync(join(d.pluginData, "session-state.json"), "utf8"));
    expect(checkpoint.session).toBeNull();
    expect(runHook("session-context.sh", d, "SessionStart")).toBe("");
    runHook("session-context.sh", d, "SessionEnd");
    expect(existsSync(join(d.pluginData, "session-history.jsonl"))).toBe(false);
  });
});
