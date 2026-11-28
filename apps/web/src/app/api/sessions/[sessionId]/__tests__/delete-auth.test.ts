/**
 * DELETE /api/sessions/:sessionId is host-only (#1197): no cookie, or a
 * cookie for another session, is a 401; a non-host cookie for this
 * session is a 403; only the host cookie deletes. Auth runs before the
 * existence check, so an unauthenticated caller can't probe which ids
 * exist.
 *
 * Real handlers, real signed tokens, a per-test SQLite database (same
 * pattern as setup-routes.test.ts).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const SESSION_ID = "00000000-0000-4000-8000-00000000d1e7";

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-delete-auth-"));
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
      body: JSON.stringify({ sessionId: SESSION_ID, name: "Doomed", worldPackId: "test-pack" }),
    })
  );
  expect(created.status).toBeLessThan(300);

  const exists = () => Boolean(storage.getSessionMeta(storage.getDb(DB_PATH), SESSION_ID));

  async function cookie(sessionId: string, isHost: boolean): Promise<string> {
    const token = await tokens.issueSessionToken({
      sessionId,
      playerId: isHost ? "host-player" : "guest-player",
      isHost,
      role: "pc",
    });
    return `${tokens.SESSION_COOKIE_NAME}=${token}`;
  }

  function del(sessionId: string, headers: Record<string, string> = {}): Promise<Response> {
    return session.DELETE(
      new Request(`http://localhost/api/sessions/${sessionId}`, { method: "DELETE", headers }),
      { params: Promise.resolve({ sessionId }) }
    );
  }

  return { exists, cookie, del };
}

describe("DELETE /api/sessions/:sessionId auth", () => {
  it("401s without a session cookie and leaves the session in place", async () => {
    const { exists, del } = await setup();
    const res = await del(SESSION_ID);
    expect(res.status).toBe(401);
    expect(exists()).toBe(true);
  });

  it("401s with another session's cookie and leaves the session in place", async () => {
    const { exists, cookie, del } = await setup();
    const res = await del(SESSION_ID, { cookie: await cookie("other-session", true) });
    expect(res.status).toBe(401);
    expect(exists()).toBe(true);
  });

  it("403s with a non-host cookie for this session and leaves the session in place", async () => {
    const { exists, cookie, del } = await setup();
    const res = await del(SESSION_ID, { cookie: await cookie(SESSION_ID, false) });
    expect(res.status).toBe(403);
    expect(exists()).toBe(true);
  });

  it("deletes the session with the host cookie", async () => {
    const { exists, cookie, del } = await setup();
    const res = await del(SESSION_ID, { cookie: await cookie(SESSION_ID, true) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, sessionId: SESSION_ID });
    expect(exists()).toBe(false);
  });

  it("answers an unauthenticated delete of an unknown id with 401, not 404", async () => {
    const { del } = await setup();
    const res = await del("no-such-session");
    expect(res.status).toBe(401);
  });

  it("still 404s a host delete of an unknown id", async () => {
    const { cookie, del } = await setup();
    const res = await del("no-such-session", { cookie: await cookie("no-such-session", true) });
    expect(res.status).toBe(404);
  });
});
