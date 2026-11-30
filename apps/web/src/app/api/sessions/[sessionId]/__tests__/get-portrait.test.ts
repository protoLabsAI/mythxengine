/**
 * GET /api/sessions/:sessionId ships each character's portraitUrl
 * (images.portrait.url, or null without one), the same shape the game-loop
 * sync snapshot carries, so the client's SET_SNAPSHOT never sees undefined.
 *
 * Real handler, a per-test SQLite database (same pattern as
 * delete-auth.test.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  type Character,
} from "@mythxengine/types";

const SESSION_ID = "00000000-0000-4000-8000-0000000090a1";

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-get-portrait-"));
  vi.stubEnv("MYTHX_DB_PATH", join(tmpDir, "test.db"));
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.resetModules();
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function character(id: string, name: string, portraitUrl?: string): Character {
  return {
    id,
    name,
    archetypeId: "scout",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 7, max: 7 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    inventory: CharacterInventorySchema.parse({ mode: "itemized", gold: 0 }),
    conditions: [],
    flags: [],
    personality: [],
    background: "Fixture",
    psychology: createEmptyPsychology(),
    ...(portraitUrl ? { images: { portrait: { url: portraitUrl } } } : {}),
  };
}

describe("GET /api/sessions/:sessionId portraitUrl", () => {
  it("returns each character's portrait url, and null for one without", async () => {
    const { getSessionManager } = await import("@/lib/sqlite-tool-context");
    const session = createEmptySession(SESSION_ID, "Portraits");
    session.characters.hero = character("hero", "Marlowe", "/media/hero.png");
    session.characters.ally = character("ally", "Wren");
    await getSessionManager().create(session);

    const route = await import("@/app/api/sessions/[sessionId]/route");
    const res = await route.GET(new Request(`http://localhost/api/sessions/${SESSION_ID}`), {
      params: Promise.resolve({ sessionId: SESSION_ID }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      gameSnapshot: { characters: Array<{ id: string; portraitUrl: string | null }> };
    };
    const byId = new Map(body.gameSnapshot.characters.map((c) => [c.id, c.portraitUrl]));
    expect(byId.get("hero")).toBe("/media/hero.png");
    expect(byId.get("ally")).toBeNull();
  });

  it("returns hiddenNPCs[].portraitUrl to the host, and null for one without", async () => {
    const { getDb, getSessionState } = await import("@mythxengine/storage");
    const { DB_PATH } = await import("@/lib/data-paths");
    const { getSessionManager } = await import("@/lib/sqlite-tool-context");
    const session = createEmptySession(SESSION_ID, "Hidden portraits");
    await getSessionManager().create(session);

    // hiddenNPCs is GM-only data outside SessionState's schema; write it
    // into the stored state JSON the route reads.
    const db = getDb(DB_PATH);
    const stored = JSON.parse(getSessionState(db, SESSION_ID) ?? "{}") as Record<string, unknown>;
    stored.hiddenNPCs = [character("spy", "Vesk", "/media/spy.png"), character("lurker", "Nobody")];
    db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(
      JSON.stringify(stored),
      SESSION_ID
    );

    // The GM view comes from the host's signed session cookie (#1360).
    const tokens = await import("@/lib/session-token");
    const token = await tokens.issueSessionToken({
      sessionId: SESSION_ID,
      playerId: "host-player",
      isHost: true,
      role: "pc",
    });
    const route = await import("@/app/api/sessions/[sessionId]/route");
    const res = await route.GET(
      new Request(`http://localhost/api/sessions/${SESSION_ID}`, {
        headers: { cookie: `${tokens.SESSION_COOKIE_NAME}=${token}` },
      }),
      { params: Promise.resolve({ sessionId: SESSION_ID }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      gameSnapshot: { gm: { hiddenNPCs: Array<{ id: string; portraitUrl: string | null }> } };
    };
    const byId = new Map(body.gameSnapshot.gm.hiddenNPCs.map((n) => [n.id, n.portraitUrl]));
    expect(byId.get("spy")).toBe("/media/spy.png");
    expect(byId.get("lurker")).toBeNull();
  });
});
