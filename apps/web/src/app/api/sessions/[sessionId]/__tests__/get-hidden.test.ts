/**
 * GET /api/sessions/:sessionId keeps hidden characters GM-only in both
 * `gameSnapshot.characters` and `gameSnapshot.combat.combatants` (#1369):
 * the host cookie sees every combatant, a player cookie and a caller with
 * no identity see no entry for a hidden character, and the hidden
 * character's id never surfaces as the current turn.
 *
 * Real handlers, real signed tokens, a per-test SQLite database (same
 * pattern as get-auth.test.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const SESSION_ID = "00000000-0000-4000-8000-000000001369";

const COMBAT_STATE = {
  characters: {
    "char-alice": { id: "char-alice", name: "Alice", hp: { current: 8, max: 10 } },
    "char-shade": {
      id: "char-shade",
      name: "The Shade",
      hp: { current: 12, max: 12 },
      hidden: true,
    },
  },
  enemies: {
    "goblin-1": { id: "goblin-1", name: "Goblin", hp: { current: 4, max: 6 } },
  },
  combat: {
    active: true,
    round: 2,
    currentTurnId: "char-alice",
    turnOrder: ["char-alice", "char-shade", "goblin-1"],
  },
};

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-get-hidden-"));
  vi.stubEnv("MYTHX_DB_PATH", join(tmpDir, "test.db"));
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

interface Combatant {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  initiative: number;
  isEnemy: boolean;
}

interface GetBody {
  gameSnapshot: {
    characters: Array<{ id: string }>;
    combat: { currentTurnId: string | null; combatants: Combatant[] } | null;
  } | null;
}

async function setup(
  overrides: { currentTurnId?: string; turnOrder?: string[] } = {},
  extraState: Record<string, unknown> = {}
) {
  const sessions = await import("@/app/api/sessions/route");
  const session = await import("@/app/api/sessions/[sessionId]/route");
  const tokens = await import("@/lib/session-token");
  const storage = await import("@mythxengine/storage");
  const { DB_PATH } = await import("@/lib/data-paths");

  const created = await sessions.POST(
    new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: SESSION_ID, name: "Hidden", worldPackId: "test-pack" }),
    })
  );
  expect(created.status).toBeLessThan(300);

  const db = storage.getDb(DB_PATH);
  const stateJson = storage.getSessionState(db, SESSION_ID);
  expect(stateJson).not.toBeNull();
  const state = {
    ...(JSON.parse(stateJson ?? "{}") as object),
    ...COMBAT_STATE,
    ...extraState,
    combat: { ...COMBAT_STATE.combat, ...overrides },
  };
  db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(JSON.stringify(state), SESSION_ID);

  async function cookie(isHost: boolean, characterId?: string): Promise<{ cookie: string }> {
    const token = await tokens.issueSessionToken({
      sessionId: SESSION_ID,
      playerId: isHost ? "host-player" : "guest-player",
      characterId,
      isHost,
      role: "pc",
    });
    return { cookie: `${tokens.SESSION_COOKIE_NAME}=${token}` };
  }

  async function get(headers: Record<string, string> = {}): Promise<GetBody> {
    const res = await session.GET(
      new Request(`http://localhost/api/sessions/${SESSION_ID}`, { headers }),
      { params: Promise.resolve({ sessionId: SESSION_ID }) }
    );
    expect(res.status).toBe(200);
    return (await res.json()) as GetBody;
  }

  return { cookie, get };
}

function ids(list: Array<{ id: string }> | undefined): string[] {
  return (list ?? []).map((entry) => entry.id);
}

describe("GET /api/sessions/:sessionId hidden characters", () => {
  it("shows the GM every character and every combatant, hidden ones included", async () => {
    const { cookie, get } = await setup();
    const body = await get(await cookie(true));
    expect(ids(body.gameSnapshot?.characters)).toEqual(["char-alice", "char-shade"]);
    expect(body.gameSnapshot?.combat?.combatants).toEqual([
      { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 3, isEnemy: false },
      { id: "char-shade", name: "The Shade", hp: 12, maxHp: 12, initiative: 2, isEnemy: false },
      { id: "goblin-1", name: "Goblin", hp: 4, maxHp: 6, initiative: 1, isEnemy: true },
    ]);
  });

  it.each([
    ["a player cookie", true],
    ["no identity", false],
  ])(
    "leaves the hidden character out of characters and combatants for %s",
    async (_label, asPlayer) => {
      const { cookie, get } = await setup();
      const body = await get(asPlayer ? await cookie(false, "char-alice") : {});
      expect(ids(body.gameSnapshot?.characters)).toEqual(["char-alice"]);
      // Remaining entries keep the initiative they had before filtering.
      expect(body.gameSnapshot?.combat?.combatants).toEqual([
        { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 3, isEnemy: false },
        { id: "goblin-1", name: "Goblin", hp: 4, maxHp: 6, initiative: 1, isEnemy: true },
      ]);
      expect(JSON.stringify(body)).not.toContain("char-shade");
      expect(JSON.stringify(body)).not.toContain("The Shade");
    }
  );

  it("does not expose a hidden character's id as the current turn to non-GM callers", async () => {
    const { cookie, get } = await setup({ currentTurnId: "char-shade" });
    const asPlayer = await get(await cookie(false, "char-alice"));
    expect(asPlayer.gameSnapshot?.combat?.currentTurnId).toBeNull();
    const anonymous = await get();
    expect(anonymous.gameSnapshot?.combat?.currentTurnId).toBeNull();
    const asGm = await get(await cookie(true));
    expect(asGm.gameSnapshot?.combat?.currentTurnId).toBe("char-shade");
  });

  it("leaves hidden NPCs out of combatants and the current turn for non-GM callers", async () => {
    const { cookie, get } = await setup(
      { currentTurnId: "cultist", turnOrder: ["char-alice", "goblin-1", "cultist"] },
      {
        enemies: {
          ...COMBAT_STATE.enemies,
          cultist: { id: "cultist", name: "Hooded Cultist", hp: { current: 5, max: 5 } },
        },
        hiddenNPCs: [{ id: "cultist", name: "Hooded Cultist", hp: 5, maxHp: 5 }],
      }
    );
    for (const headers of [await cookie(false, "char-alice"), {}]) {
      const body = await get(headers);
      expect(body.gameSnapshot?.combat?.currentTurnId).toBeNull();
      expect(body.gameSnapshot?.combat?.combatants).toEqual([
        { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 3, isEnemy: false },
        { id: "goblin-1", name: "Goblin", hp: 4, maxHp: 6, initiative: 2, isEnemy: true },
      ]);
      expect(JSON.stringify(body)).not.toContain("cultist");
    }
    const asGm = await get(await cookie(true));
    expect(asGm.gameSnapshot?.combat?.currentTurnId).toBe("cultist");
    expect(ids(asGm.gameSnapshot?.combat?.combatants)).toEqual([
      "char-alice",
      "goblin-1",
      "cultist",
    ]);
  });
});

describe("GET /api/sessions/:sessionId hidden NPC only in hiddenNPCs (#1385)", () => {
  const WATCHER_STATE = {
    hiddenNPCs: [{ id: "watcher", name: "Silent Watcher", hp: 7, maxHp: 9 }],
  };
  const WATCHER_COMBAT = {
    currentTurnId: "watcher",
    turnOrder: ["char-alice", "goblin-1", "watcher"],
  };

  it("shows the GM the hidden NPC's real name and HP", async () => {
    const { cookie, get } = await setup(WATCHER_COMBAT, WATCHER_STATE);
    const asGm = await get(await cookie(true));
    expect(asGm.gameSnapshot?.combat?.currentTurnId).toBe("watcher");
    expect(asGm.gameSnapshot?.combat?.combatants).toEqual([
      { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 3, isEnemy: false },
      { id: "goblin-1", name: "Goblin", hp: 4, maxHp: 6, initiative: 2, isEnemy: true },
      { id: "watcher", name: "Silent Watcher", hp: 7, maxHp: 9, initiative: 1, isEnemy: false },
    ]);
  });

  it("gives non-GM callers no entry for it", async () => {
    const { cookie, get } = await setup(WATCHER_COMBAT, WATCHER_STATE);
    for (const headers of [await cookie(false, "char-alice"), {}]) {
      const body = await get(headers);
      expect(body.gameSnapshot?.combat?.currentTurnId).toBeNull();
      expect(body.gameSnapshot?.combat?.combatants).toEqual([
        { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 3, isEnemy: false },
        { id: "goblin-1", name: "Goblin", hp: 4, maxHp: 6, initiative: 2, isEnemy: true },
      ]);
      expect(JSON.stringify(body)).not.toContain("watcher");
      expect(JSON.stringify(body)).not.toContain("Silent Watcher");
    }
  });
});

describe("GET /api/sessions/:sessionId combatant HP (#1387)", () => {
  it("reads a stored maxHp beside an hp object with no max", async () => {
    const { cookie, get } = await setup(
      { currentTurnId: "char-alice", turnOrder: ["char-alice", "ogre"] },
      { enemies: { ogre: { id: "ogre", name: "Ogre", hp: { current: 5 }, maxHp: 20 } } }
    );
    const asGm = await get(await cookie(true));
    expect(asGm.gameSnapshot?.combat?.combatants).toEqual([
      { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 2, isEnemy: false },
      { id: "ogre", name: "Ogre", hp: 5, maxHp: 20, initiative: 1, isEnemy: true },
    ]);
  });
});

describe("GET /api/sessions/:sessionId hidden enemies (#1381)", () => {
  const LURKER_STATE = {
    enemies: {
      ...COMBAT_STATE.enemies,
      lurker: {
        id: "lurker",
        name: "Ceiling Lurker",
        hp: { current: 8, max: 8 },
        hidden: true,
      },
    },
  };

  it("shows the GM a hidden enemy as a combatant and as the current turn", async () => {
    const { cookie, get } = await setup(
      { currentTurnId: "lurker", turnOrder: ["char-alice", "goblin-1", "lurker"] },
      LURKER_STATE
    );
    const asGm = await get(await cookie(true));
    expect(asGm.gameSnapshot?.combat?.currentTurnId).toBe("lurker");
    expect(asGm.gameSnapshot?.combat?.combatants).toEqual([
      { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 3, isEnemy: false },
      { id: "goblin-1", name: "Goblin", hp: 4, maxHp: 6, initiative: 2, isEnemy: true },
      { id: "lurker", name: "Ceiling Lurker", hp: 8, maxHp: 8, initiative: 1, isEnemy: true },
    ]);
  });

  it("leaves a hidden enemy out of combatants and the current turn for non-GM callers", async () => {
    const { cookie, get } = await setup(
      { currentTurnId: "lurker", turnOrder: ["char-alice", "goblin-1", "lurker"] },
      LURKER_STATE
    );
    for (const headers of [await cookie(false, "char-alice"), {}]) {
      const body = await get(headers);
      expect(body.gameSnapshot?.combat?.currentTurnId).toBeNull();
      expect(body.gameSnapshot?.combat?.combatants).toEqual([
        { id: "char-alice", name: "Alice", hp: 8, maxHp: 10, initiative: 3, isEnemy: false },
        { id: "goblin-1", name: "Goblin", hp: 4, maxHp: 6, initiative: 2, isEnemy: true },
      ]);
      expect(JSON.stringify(body)).not.toContain("lurker");
      expect(JSON.stringify(body)).not.toContain("Ceiling Lurker");
    }
  });
});
