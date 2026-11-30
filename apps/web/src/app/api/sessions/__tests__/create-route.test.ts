/**
 * POST /api/sessions/create — creates a multiplayer session with the
 * creator as host, against the real handler and a per-test SQLite
 * database.
 *
 *   - the happy path returns sessionId / joinCode / gmPlayerId / name,
 *     sets a host session cookie, and persists the session
 *   - malformed JSON and schema-invalid bodies are rejected with 400
 *
 * Same pattern as the setup route tests: stub the env the data paths
 * read at module init, reset modules, dynamic-import the handler.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-create-route-"));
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

interface CreateResponse {
  sessionId: string;
  joinCode: string;
  gmPlayerId: string;
  name: string;
}

function post(body: string): Request {
  return new Request("http://localhost/api/sessions/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

/** The `mythx-session` cookie value from a Set-Cookie header. */
function sessionCookie(res: Response): string | undefined {
  const header = res.headers.get("set-cookie") ?? "";
  return header.match(/mythx-session=([^;]+)/)?.[1];
}

describe("POST /api/sessions/create", () => {
  it("creates the session, issues a host token, and persists the host as a player", async () => {
    const { POST } = await import("@/app/api/sessions/create/route");
    const res = await POST(
      post(
        JSON.stringify({ name: "Night Market", displayName: "Aria", worldPackId: "ashen-reach" })
      )
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as CreateResponse;
    expect(body.name).toBe("Night Market");
    expect(body.sessionId).toMatch(/^session-/);
    expect(body.gmPlayerId).toMatch(/^player-/);
    expect(body.joinCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);

    // The cookie carries a verifiable host token for this session.
    const token = sessionCookie(res);
    expect(token).toBeDefined();
    const { verifySessionToken } = await import("@/lib/session-token");
    const identity = await verifySessionToken(token ?? "");
    expect(identity).toMatchObject({
      sessionId: body.sessionId,
      playerId: body.gmPlayerId,
      isHost: true,
      role: "pc",
    });

    // The session landed in the db with the host wired in.
    const { getSessionManager } = await import("@/lib/sqlite-tool-context");
    const stored = await getSessionManager().get(body.sessionId);
    expect(stored).not.toBeNull();
    expect(stored?.metadata.name).toBe("Night Market");
    expect(stored?.worldPackId).toBe("ashen-reach");
    expect(stored?.players?.[body.gmPlayerId]).toMatchObject({
      name: "Aria",
      role: "pc",
      controlType: "human",
    });
    expect(stored?.worldState?.joinCode).toBe(body.joinCode);

    // `hostPlayerId` isn't on SessionState, so read it off the raw row.
    const { getSharedDb } = await import("@/lib/sqlite-tool-context");
    const row = getSharedDb()
      .prepare(
        "SELECT json_extract(state, '$.hostPlayerId') AS hostPlayerId FROM sessions WHERE id = ?"
      )
      .get(body.sessionId) as { hostPlayerId: string | null } | undefined;
    expect(row?.hostPlayerId).toBe(body.gmPlayerId);
  });

  it("rejects a body that is not JSON with 400", async () => {
    const { POST } = await import("@/app/api/sessions/create/route");
    const res = await POST(post("{not json"));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON body" });
  });

  it.each([
    ["missing name", { displayName: "Aria" }],
    ["empty name", { name: "", displayName: "Aria" }],
    ["missing displayName", { name: "Night Market" }],
    ["displayName over 50 chars", { name: "Night Market", displayName: "x".repeat(51) }],
    ["non-string worldPackId", { name: "Night Market", displayName: "Aria", worldPackId: 7 }],
  ])("rejects an invalid body (%s) with 400 and persists nothing", async (_label, body) => {
    const { POST } = await import("@/app/api/sessions/create/route");
    const res = await POST(post(JSON.stringify(body)));

    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: string };
    expect(json.error).toBe("Invalid request");
    expect(res.headers.get("set-cookie")).toBeNull();

    const { getSharedDb } = await import("@/lib/sqlite-tool-context");
    const row = getSharedDb().prepare("SELECT COUNT(*) AS c FROM sessions").get() as {
      c: number;
    };
    expect(row.c).toBe(0);
  });
});
