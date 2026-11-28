/**
 * GET /frame error paths (#1065 items 2-3).
 *
 * The route re-reads the session revision around each projection attempt and
 * answers 409 FRAME_CHANGED when it moves on all three. Any throw after the
 * auth check is a no-store 500 `{ code: "FRAME_ERROR" }`, never Next's bare
 * 500. A `sessions.state` that is not JSON only omits `pending`.
 *
 * Storage is a real SQLite file in a temp directory this test owns;
 * `projectGameFrame` is wrapped so each test can bump the revision, throw,
 * or stand in for a projection over a corrupt row.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { createEmptySession, type GameFrame } from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { vi: hoistedVi } = await import("vitest");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-errors-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    project: hoistedVi.fn<(sessionId: string) => Promise<GameFrame | null> | undefined>(),
  };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@/server/frames/project", async (original) => {
  const actual = await original<typeof import("@/server/frames/project")>();
  return {
    ...actual,
    projectGameFrame: (sessionId: string, opts?: { turn?: number }) =>
      fixture.project(sessionId) ?? actual.projectGameFrame(sessionId, opts),
  };
});

const { getSessionManager, getSharedDb } = await import("@/lib/sqlite-tool-context");
const { projectGameFrame: realProject } =
  await vi.importActual<typeof import("@/server/frames/project")>("@/server/frames/project");
const { GET: getFrame } = await import("@/app/api/sessions/[sessionId]/frame/route");

let sessionId: string;
let counter = 0;

beforeEach(async () => {
  sessionId = `errors-${++counter}`;
  await getSessionManager().create(createEmptySession(sessionId, "Errors fixture"));
  fixture.project.mockReset();
  fixture.project.mockReturnValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function bumpRevision(): void {
  getSharedDb().prepare("UPDATE sessions SET revision = revision + 1 WHERE id = ?").run(sessionId);
}

async function readFrame(): Promise<{
  status: number;
  cacheControl: string | null;
  body: Record<string, unknown>;
}> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  const res = await getFrame(
    new Request(`http://localhost/api/sessions/${sessionId}/frame`, {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    }),
    { params: Promise.resolve({ sessionId }) }
  );
  return {
    status: res.status,
    cacheControl: res.headers.get("cache-control"),
    body: (await res.json()) as Record<string, unknown>,
  };
}

describe("GET /frame revision stability", () => {
  it("answers 409 FRAME_CHANGED with no-store when the revision moves on every attempt", async () => {
    fixture.project.mockImplementation((id) => {
      bumpRevision();
      return realProject(id);
    });

    const { status, cacheControl, body } = await readFrame();

    expect(status).toBe(409);
    expect(body.code).toBe("FRAME_CHANGED");
    expect(cacheControl).toContain("no-store");
    expect(fixture.project).toHaveBeenCalledTimes(3);
  });

  it("answers 200 when the revision is stable on the second attempt", async () => {
    fixture.project
      .mockImplementationOnce((id) => {
        bumpRevision();
        return realProject(id);
      })
      .mockImplementation((id) => realProject(id));

    const { status, cacheControl, body } = await readFrame();

    expect(status).toBe(200);
    expect(cacheControl).toContain("no-store");
    expect(body.frame).toBeDefined();
    expect(body.reviewToken).toMatch(/^session-revision:\d+$/);
    expect(fixture.project).toHaveBeenCalledTimes(2);
  });
});

describe("GET /frame error boundary", () => {
  it("answers a no-store JSON 500 FRAME_ERROR when the projection throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fixture.project.mockImplementation(() => Promise.reject(new Error("projection exploded")));

    const { status, cacheControl, body } = await readFrame();

    expect(status).toBe(500);
    expect(cacheControl).toContain("no-store");
    expect(body).toEqual({ error: "Frame unavailable", code: "FRAME_ERROR" });
    expect(error.mock.calls.some((args) => String(args[0]).includes(sessionId))).toBe(true);
  });

  it("ships the frame without pending when sessions.state is not valid JSON", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const frame = await realProject(sessionId);
    expect(frame).not.toBeNull();
    getSharedDb().prepare("UPDATE sessions SET state = ? WHERE id = ?").run("{not json", sessionId);
    fixture.project.mockImplementation(() => Promise.resolve(frame));

    const { status, cacheControl, body } = await readFrame();

    expect(status).toBe(200);
    expect(cacheControl).toContain("no-store");
    expect(body.frame).toEqual(frame);
    expect("pending" in body).toBe(false);
    expect(warn.mock.calls.some((args) => String(args[0]).includes(sessionId))).toBe(true);
  });
});
