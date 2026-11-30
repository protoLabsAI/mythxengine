/**
 * #1375: the player-safe snapshot (`buildGameSnapshot`, broadcast to every
 * client) leaves hidden characters, hidden enemies (#1381) and hidden NPCs out of
 * `combat.combatants`, and never names one as `currentTurnId`. The GM
 * snapshot (`buildGmGameSnapshot`) keeps every combatant.
 *
 * Storage is a real SQLite file in a temp directory this test owns; the
 * stored state is written raw so `hidden` and `hiddenNPCs` reach the
 * snapshot builder exactly as persisted.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { createEmptySession } from "@mythxengine/types";
import { closeSqliteConnections, getDb } from "@mythxengine/storage";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-sync-hidden-"));
  return { directory, dbPath: join(directory, "fixture.db") };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));

const { getSessionManager } = await import("@/lib/sqlite-tool-context");
const { buildGameSnapshot, buildGmGameSnapshot, isHiddenCombatant } = await import("../sync");

let sessionId: string;
let counter = 0;

async function seedSession(currentTurnId: string): Promise<void> {
  await getSessionManager().create(createEmptySession(sessionId, "Hidden combat fixture"));
  const db = getDb(fixture.dbPath);
  const row = db.prepare("SELECT state FROM sessions WHERE id = ?").get(sessionId) as {
    state: string;
  };
  const state = JSON.parse(row.state) as Record<string, unknown>;
  state.characters = {
    rook: { id: "rook", name: "Rook", hp: { current: 6, max: 7 } },
    shade: { id: "shade", name: "The Shade", hp: { current: 9, max: 9 }, hidden: true },
  };
  state.enemies = {
    goblin: { id: "goblin", name: "Goblin", hp: { current: 4, max: 6 } },
    cultist: { id: "cultist", name: "Hooded Cultist", hp: { current: 5, max: 5 } },
    lurker: { id: "lurker", name: "Ceiling Lurker", hp: { current: 8, max: 8 }, hidden: true },
  };
  state.hiddenNPCs = [{ id: "cultist", name: "Hooded Cultist", hp: 5, maxHp: 5 }];
  state.combat = {
    active: true,
    round: 1,
    currentTurnId,
    turnOrder: ["rook", "shade", "goblin", "cultist", "lurker"],
  };
  db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(JSON.stringify(state), sessionId);
}

beforeEach(() => {
  sessionId = `sync-hidden-${++counter}`;
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

describe("buildSnapshot combat combatants", () => {
  it("drops hidden characters, hidden enemies and hidden NPCs from the player snapshot", async () => {
    await seedSession("rook");
    const snapshot = buildGameSnapshot(sessionId);
    expect(snapshot?.combat?.currentTurnId).toBe("rook");
    // Remaining entries keep the initiative they had before filtering.
    expect(snapshot?.combat?.combatants).toEqual([
      { id: "rook", name: "Rook", hp: 6, maxHp: 7, initiative: 5, isEnemy: false },
      { id: "goblin", name: "Goblin", hp: 4, maxHp: 6, initiative: 3, isEnemy: true },
    ]);
    const serialized = JSON.stringify(snapshot);
    for (const leaked of [
      "shade",
      "The Shade",
      "cultist",
      "Hooded Cultist",
      "lurker",
      "Ceiling Lurker",
    ]) {
      expect(serialized).not.toContain(leaked);
    }
  });

  it.each(["shade", "cultist", "lurker"])(
    "sends a null current turn to players when it names hidden %s",
    async (hiddenId) => {
      await seedSession(hiddenId);
      expect(buildGameSnapshot(sessionId)?.combat?.currentTurnId).toBeNull();
      expect(buildGmGameSnapshot(sessionId)?.combat?.currentTurnId).toBe(hiddenId);
    }
  );

  it("keeps every combatant in the GM snapshot", async () => {
    await seedSession("shade");
    expect(buildGmGameSnapshot(sessionId)?.combat?.combatants).toEqual([
      { id: "rook", name: "Rook", hp: 6, maxHp: 7, initiative: 5, isEnemy: false },
      { id: "shade", name: "The Shade", hp: 9, maxHp: 9, initiative: 4, isEnemy: false },
      { id: "goblin", name: "Goblin", hp: 4, maxHp: 6, initiative: 3, isEnemy: true },
      { id: "cultist", name: "Hooded Cultist", hp: 5, maxHp: 5, initiative: 2, isEnemy: true },
      { id: "lurker", name: "Ceiling Lurker", hp: 8, maxHp: 8, initiative: 1, isEnemy: true },
    ]);
  });
});

describe("buildSnapshot hidden NPC only in hiddenNPCs (#1387)", () => {
  async function seedWatcher(): Promise<void> {
    await getSessionManager().create(createEmptySession(sessionId, "Hidden NPC fixture"));
    const db = getDb(fixture.dbPath);
    const row = db.prepare("SELECT state FROM sessions WHERE id = ?").get(sessionId) as {
      state: string;
    };
    const state = JSON.parse(row.state) as Record<string, unknown>;
    state.characters = { rook: { id: "rook", name: "Rook", hp: { current: 6, max: 7 } } };
    state.enemies = { goblin: { id: "goblin", name: "Goblin", hp: { current: 4, max: 6 } } };
    state.hiddenNPCs = [{ id: "watcher", name: "Silent Watcher", hp: 7, maxHp: 9 }];
    state.combat = {
      active: true,
      round: 1,
      currentTurnId: "watcher",
      turnOrder: ["rook", "goblin", "watcher"],
    };
    db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(JSON.stringify(state), sessionId);
  }

  it("shows the GM the hidden NPC's real name and HP", async () => {
    await seedWatcher();
    const snapshot = buildGmGameSnapshot(sessionId);
    expect(snapshot?.combat?.currentTurnId).toBe("watcher");
    expect(snapshot?.combat?.combatants).toEqual([
      { id: "rook", name: "Rook", hp: 6, maxHp: 7, initiative: 3, isEnemy: false },
      { id: "goblin", name: "Goblin", hp: 4, maxHp: 6, initiative: 2, isEnemy: true },
      { id: "watcher", name: "Silent Watcher", hp: 7, maxHp: 9, initiative: 1, isEnemy: false },
    ]);
  });

  it("leaves it out of the player snapshot", async () => {
    await seedWatcher();
    const snapshot = buildGameSnapshot(sessionId);
    expect(snapshot?.combat?.currentTurnId).toBeNull();
    expect(snapshot?.combat?.combatants).toEqual([
      { id: "rook", name: "Rook", hp: 6, maxHp: 7, initiative: 3, isEnemy: false },
      { id: "goblin", name: "Goblin", hp: 4, maxHp: 6, initiative: 2, isEnemy: true },
    ]);
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain("watcher");
    expect(serialized).not.toContain("Silent Watcher");
  });
});

describe("isHiddenCombatant", () => {
  const state = {
    characters: { rook: {}, shade: { hidden: true } },
    enemies: { goblin: { hidden: false }, lurker: { hidden: true } },
    hiddenNPCs: [{ id: "cultist" }],
  };

  it.each([
    ["rook", false],
    ["shade", true],
    ["goblin", false],
    ["lurker", true],
    ["cultist", true],
    ["unknown", false],
  ])("%s → %s", (id, expected) => {
    expect(isHiddenCombatant(state, id)).toBe(expected);
  });

  it("treats every id as visible when the state has no hidden data", () => {
    expect(isHiddenCombatant({}, "rook")).toBe(false);
  });
});
