/**
 * POST /frame/turn marks every response no-store (#1365): not only the 200,
 * 400 and 404, but the ledger's 409s, a FrameRequestError, a cancelled
 * request and the 500/503 failure paths. A cached error would replay a stale
 * refusal to a player whose turn has since moved on.
 *
 * Real SQLite and the real request ledger; only runFrameTurn is scripted.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { LoadAPIKeyError } from "ai";
import { createEmptySession, type GameFrame } from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-turn-no-store-"));
  return { directory, dbPath: join(directory, "fixture.db"), runFrameTurn: vi.fn() };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@/server/frames/executor", () => ({ runFrameTurn: fixture.runFrameTurn }));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: vi.fn() }));

const { getSessionManager } = await import("@/lib/sqlite-tool-context");
const { POST: postTurn } = await import("../route");

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  sessionId = `no-store-${++counter}`;
  await getSessionManager().create(createEmptySession(sessionId, "No-store fixture"));
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function frame(): GameFrame {
  return {
    id: "frame-1",
    sessionId,
    turn: 1,
    sceneType: "exploration",
    location: null,
    image: { url: null, status: "none" },
    narration: "",
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
  };
}

async function turn(
  requestId: string,
  body: { text?: string; expectedTurn?: number } = {},
  signal?: AbortSignal
): Promise<Response> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return postTurn(
    new Request(`http://localhost/api/sessions/${sessionId}/frame/turn`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE_NAME}=${token}` },
      body: JSON.stringify({ requestId, text: "Look around", expectedTurn: 0, ...body }),
      signal,
    }),
    { params: Promise.resolve({ sessionId }) }
  );
}

function expectNoStore(response: Response): void {
  expect(response.headers.get("cache-control")).toContain("no-store");
}

describe("POST /frame/turn Cache-Control", () => {
  it("marks the 409 for a request already running no-store", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fixture.runFrameTurn.mockImplementationOnce(async () => {
      await gate;
      const next = frame();
      return { frame: next, beats: [next] };
    });
    const requestId = randomUUID();

    const first = turn(requestId);
    await vi.waitFor(() => expect(fixture.runFrameTurn).toHaveBeenCalledTimes(1));

    const second = await turn(requestId);
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ code: "FRAME_REQUEST_ACTIVE" });
    expectNoStore(second);

    release();
    expect((await first).status).toBe(200);
  });

  it("marks the ledger's request-id conflict 409 no-store", async () => {
    fixture.runFrameTurn.mockImplementationOnce(async () => {
      const next = frame();
      return { frame: next, beats: [next] };
    });
    const requestId = randomUUID();
    expect((await turn(requestId)).status).toBe(200);

    const conflict = await turn(requestId, { text: "Something else" });

    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: "REQUEST_ID_CONFLICT" });
    expectNoStore(conflict);
  });

  it("marks a FrameRequestError (stale turn) no-store", async () => {
    const response = await turn(randomUUID(), { expectedTurn: 7 });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_STALE" });
    expectNoStore(response);
    expect(fixture.runFrameTurn).not.toHaveBeenCalled();
  });

  it("marks a request cancelled before it started no-store", async () => {
    const controller = new AbortController();
    controller.abort();

    const response = await turn(randomUUID(), {}, controller.signal);

    expect(response.status).toBe(499);
    expectNoStore(response);
  });

  it("marks the 500 recovery response no-store", async () => {
    fixture.runFrameTurn.mockRejectedValueOnce(new Error("model stream broke"));

    const response = await turn(randomUUID());

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: "FRAME_RECOVERY_REQUIRED" });
    expectNoStore(response);
  });

  it("marks the 503 provider-failure response no-store", async () => {
    fixture.runFrameTurn.mockRejectedValueOnce(
      new LoadAPIKeyError({ message: "OpenAI API key is missing." })
    );

    const response = await turn(randomUUID());

    expect(response.status).toBe(503);
    expectNoStore(response);
  });
});
