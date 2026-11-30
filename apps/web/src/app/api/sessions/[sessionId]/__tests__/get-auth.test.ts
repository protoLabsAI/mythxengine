/**
 * GET /api/sessions/:sessionId derives role and actorId from the signed
 * session cookie, never the query string (#1360): the host cookie sees the
 * GM view, a non-host cookie sees only its own character's private state,
 * and no cookie (or another session's cookie) gets the shared view. The
 * response is per-caller, so it is never cacheable.
 *
 * Real handlers, real signed tokens, a per-test SQLite database (same
 * pattern as delete-auth.test.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const SESSION_ID = "00000000-0000-4000-8000-0000000006e7";

const SECRET_STATE = {
  gmNotes: ["The innkeeper is the cult leader"],
  hiddenNPCs: [{ id: "cultist", name: "Hooded Cultist", hp: 5, maxHp: 5 }],
  playerPrivate: {
    "char-alice": { secretGoals: ["Find the sister"] },
    "char-bob": { secretGoals: ["Steal the relic"] },
  },
};

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-get-auth-"));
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

interface GetBody {
  session: { id: string } | null;
  gameSnapshot: { gm?: { secretNotes: string[] }; playerPrivate?: unknown } | null;
  error?: string;
}

async function setup() {
  const sessions = await import("@/app/api/sessions/route");
  const session = await import("@/app/api/sessions/[sessionId]/route");
  const tokens = await import("@/lib/session-token");
  const storage = await import("@mythxengine/storage");
  const { DB_PATH } = await import("@/lib/data-paths");

  const created = await sessions.POST(
    new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: SESSION_ID, name: "Secrets", worldPackId: "test-pack" }),
    })
  );
  expect(created.status).toBeLessThan(300);

  const db = storage.getDb(DB_PATH);
  const stateJson = storage.getSessionState(db, SESSION_ID);
  expect(stateJson).not.toBeNull();
  const state = { ...(JSON.parse(stateJson ?? "{}") as object), ...SECRET_STATE };
  db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(JSON.stringify(state), SESSION_ID);

  function setRawState(raw: string): void {
    db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(raw, SESSION_ID);
  }

  async function cookie(
    sessionId: string,
    isHost: boolean,
    characterId?: string
  ): Promise<{ cookie: string }> {
    const token = await tokens.issueSessionToken({
      sessionId,
      playerId: isHost ? "host-player" : "guest-player",
      characterId,
      isHost,
      role: "pc",
    });
    return { cookie: `${tokens.SESSION_COOKIE_NAME}=${token}` };
  }

  async function get(
    query = "",
    headers: Record<string, string> = {}
  ): Promise<{ res: Response; body: GetBody }> {
    const res = await session.GET(
      new Request(`http://localhost/api/sessions/${SESSION_ID}${query}`, { headers }),
      { params: Promise.resolve({ sessionId: SESSION_ID }) }
    );
    return { res, body: (await res.json()) as GetBody };
  }

  return { cookie, get, setRawState };
}

describe("GET /api/sessions/:sessionId auth", () => {
  it("ignores ?role=gm without a cookie and returns the shared view", async () => {
    const { get } = await setup();
    const { res, body } = await get("?role=gm&actorId=char-alice");
    expect(res.status).toBe(200);
    expect(body.session?.id).toBe(SESSION_ID);
    expect(body.gameSnapshot).not.toBeNull();
    expect(body.gameSnapshot?.gm).toBeUndefined();
    expect(body.gameSnapshot?.playerPrivate).toBeUndefined();
  });

  it("returns the GM view to the host cookie", async () => {
    const { cookie, get } = await setup();
    const { res, body } = await get("", await cookie(SESSION_ID, true));
    expect(res.status).toBe(200);
    expect(body.gameSnapshot?.gm?.secretNotes).toEqual(SECRET_STATE.gmNotes);
    expect(body.gameSnapshot?.playerPrivate).toBeUndefined();
  });

  it("returns only the cookie's own character's private state, whatever ?actorId says", async () => {
    const { cookie, get } = await setup();
    const { res, body } = await get(
      "?role=gm&actorId=char-bob",
      await cookie(SESSION_ID, false, "char-alice")
    );
    expect(res.status).toBe(200);
    expect(body.gameSnapshot?.gm).toBeUndefined();
    expect(body.gameSnapshot?.playerPrivate).toEqual(SECRET_STATE.playerPrivate["char-alice"]);
  });

  it("returns no private state to a non-host cookie without a character", async () => {
    const { cookie, get } = await setup();
    const { body } = await get("?actorId=char-bob", await cookie(SESSION_ID, false));
    expect(body.gameSnapshot?.gm).toBeUndefined();
    expect(body.gameSnapshot?.playerPrivate).toBeUndefined();
  });

  it("treats a host cookie for another session as no identity", async () => {
    const { cookie, get } = await setup();
    const { res, body } = await get("", await cookie("other-session", true));
    expect(res.status).toBe(200);
    expect(body.gameSnapshot?.gm).toBeUndefined();
    expect(body.gameSnapshot?.playerPrivate).toBeUndefined();
  });

  it("treats a player cookie for another session as no identity", async () => {
    const { cookie, get } = await setup();
    const { body } = await get("", await cookie("other-session", false, "char-alice"));
    expect(body.gameSnapshot?.playerPrivate).toBeUndefined();
  });

  it("sets Cache-Control: no-store", async () => {
    const { cookie, get } = await setup();
    const { res } = await get("", await cookie(SESSION_ID, true));
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns a 500 with an error body when the stored state can't be read", async () => {
    const { get, setRawState } = await setup();
    setRawState("{not json");
    const { res, body } = await get();
    expect(res.status).toBe(500);
    expect(body.error).toBeTruthy();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
