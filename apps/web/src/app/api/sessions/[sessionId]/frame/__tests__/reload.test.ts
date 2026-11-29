/**
 * What a reload reads back of a frame's scene art (#716).
 *
 * The page learns how a frame's art turned out in two ways: live, from
 * FRAME_IMAGE_READY / FRAME_IMAGE_UNAVAILABLE, and after a reload, from
 * GET /frame and GET /frame/history. The two must agree, and a reload
 * must never bring back a CONJURING pulse for art that is not coming.
 *
 * Each test drives a frame through the real scene-art module, then reads
 * it back through the real route handlers. Storage is a real SQLite file
 * in a temp directory this test owns. The image generator is a mock: no
 * network, no paid generation.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { createEmptySession, type GameFrame } from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-reload-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    generate: vi.fn(),
    publish: vi.fn(),
  };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@mythxengine/tools", async (original) => ({
  ...(await original<typeof import("@mythxengine/tools")>()),
  generateSceneImageTool: { handler: (...args: unknown[]) => fixture.generate(...args) },
}));
vi.mock("@/server/eventBus", async (original) => ({
  ...(await original<typeof import("@/server/eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { createSqliteToolContext, getSessionManager } = await import("@/lib/sqlite-tool-context");
const { FrameStreamEventTypes } = await import("@/server/frames/stream-events");
const { GET: getFrame } = await import("@/app/api/sessions/[sessionId]/frame/route");
const { GET: getHistory } = await import("@/app/api/sessions/[sessionId]/frame/history/route");
let requestSceneArt: (typeof import("@/server/frames/scene-art"))["requestSceneArt"];

const NONE = { url: null, status: "none" };

let sessionId: string;
let counter = 0;

beforeEach(async () => {
  fixture.generate.mockReset();
  fixture.publish.mockReset();
  // The provider cool-down is process state; a fresh module per test
  // keeps one test's failure from shutting the next test's window.
  vi.resetModules();
  ({ requestSceneArt } = await import("@/server/frames/scene-art"));
  sessionId = `reload-${++counter}`;
  await getSessionManager().create(createEmptySession(sessionId, "Reload fixture"));
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function frameAt(turn: number): GameFrame {
  return {
    id: `frame-${turn}`,
    sessionId,
    turn,
    sceneType: "exploration",
    location: "The Sunken Stair",
    image: { url: null, status: "none" },
    narration: `Beat ${turn}.`,
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
  };
}

/** Decide the slot the way the executor does, before the frame is stored. */
function requestArt(frame: GameFrame) {
  return requestSceneArt(createSqliteToolContext(), frame, {
    sessionId,
    worldPackId: "pack",
    locationId: "loc-stair",
  });
}

/** Append a frame the way the executor does: it becomes lastFrame too. */
async function storeFrame(frame: GameFrame): Promise<void> {
  await getSessionManager().mutate(sessionId, (state) => {
    const prior = (state.worldState.frameHistory as GameFrame[] | undefined) ?? [];
    state.worldState = {
      ...state.worldState,
      frameTurn: frame.turn,
      lastFrame: frame,
      frameHistory: [...prior, frame],
    };
  });
}

/** One executor turn: decide the slot, store the frame, then start. */
async function playTurn(frame: GameFrame): Promise<void> {
  const request = await requestArt(frame);
  expect(frame.image.status).toBe("pending");
  await storeFrame(frame);
  request?.start();
}

/** Everything a reloaded page reads: GET /frame, then GET /frame/history. */
async function reload(): Promise<{ live: GameFrame; history: GameFrame[]; reviewToken: string }> {
  const base = `http://localhost/api/sessions/${sessionId}/frame`;
  const params = () => ({ params: Promise.resolve({ sessionId }) });
  const live = await getFrame(await sessionRequest(base, sessionId), params());
  const past = await getHistory(await sessionRequest(`${base}/history`, sessionId), params());
  expect(live.status).toBe(200);
  expect(live.headers.get("cache-control")).toContain("no-store");
  expect(past.status).toBe(200);
  const liveBody = (await live.json()) as { frame: GameFrame; reviewToken: string };
  return {
    live: liveBody.frame,
    history: ((await past.json()) as { frames: GameFrame[] }).frames,
    reviewToken: liveBody.reviewToken,
  };
}

function published(type: string): unknown[] {
  return fixture.publish.mock.calls
    .map(([, event]) => event as { type: string; payload: unknown })
    .filter((event) => event.type === type)
    .map((event) => event.payload);
}

/** Lets a detached generation run to completion. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

describe("reloading after scene art settled", () => {
  it("reads art that landed back, on the live frame and in history", async () => {
    fixture.generate.mockResolvedValue({ imageUrl: "/api/media/world/pack/stair.png" });
    await playTurn(frameAt(1));
    await settle();

    const ready = { url: "/api/media/world/pack/stair.png", status: "ready" };
    const { live, history, reviewToken } = await reload();
    expect(reviewToken).toMatch(/^session-revision:\d+$/);
    expect(live).toMatchObject({ id: "frame-1", image: ready });
    expect(history.map((f) => [f.id, f.image])).toEqual([["frame-1", ready]]);
  });

  it("reads art that failed back as no viewport, on the live frame and in history", async () => {
    fixture.generate.mockRejectedValue(new Error("pixelgen unreachable"));
    await playTurn(frameAt(1));
    await settle();

    // What a reload reads agrees with what the live page was told.
    expect(published(FrameStreamEventTypes.IMAGE_UNAVAILABLE)).toEqual([{ frameId: "frame-1" }]);
    const { live, history } = await reload();
    expect(live).toMatchObject({ id: "frame-1", image: NONE });
    expect(history.map((f) => [f.id, f.image])).toEqual([["frame-1", NONE]]);
  });
});

describe("reloading before scene art settled", () => {
  it("reads a slot still generating back as none, and the art once it lands", async () => {
    const art = deferred<{ imageUrl: string }>();
    fixture.generate.mockReturnValue(art.promise);
    await playTurn(frameAt(1));

    const during = await reload();
    expect(during.live.image).toEqual(NONE);
    expect(during.history.map((f) => f.image)).toEqual([NONE]);

    // The art still reaches the reloaded page, which applies it over
    // `none` by frame id, and the next reload reads it back.
    art.resolve({ imageUrl: "/art.png" });
    await settle();
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([
      { frameId: "frame-1", url: "/art.png" },
    ]);
    const ready = { url: "/art.png", status: "ready" };
    const after = await reload();
    expect(after.live.image).toEqual(ready);
    expect(after.history.map((f) => f.image)).toEqual([ready]);
  });

  it("never serves the pulse for a slot whose generation died with the server", async () => {
    // Stored `pending`, but the process that would have settled it is
    // gone: the app quit while art was generating. Nothing will ever
    // resolve this slot.
    const stranded = frameAt(1);
    await requestArt(stranded);
    expect(stranded.image.status).toBe("pending");
    await storeFrame(stranded);
    // A later turn moves it into the past, where the player pages back to it.
    await storeFrame(frameAt(2));

    const { live, history } = await reload();
    expect(live.turn).toBe(2);
    expect(history.map((f) => [f.turn, f.image])).toEqual([
      [1, NONE],
      [2, NONE],
    ]);
  });
});

describe("history beats (#863 Phase 1)", () => {
  /** Reads GET /frame/history's full body. */
  async function history(): Promise<{ frames: GameFrame[]; beats: Record<string, GameFrame[]> }> {
    const res = await getHistory(
      await sessionRequest(`http://localhost/api/sessions/${sessionId}/frame/history`, sessionId),
      { params: Promise.resolve({ sessionId }) }
    );
    expect(res.status).toBe(200);
    return (await res.json()) as { frames: GameFrame[]; beats: Record<string, GameFrame[]> };
  }

  function beat(turn: number, id: string, overrides: Partial<GameFrame> = {}): GameFrame {
    return { ...frameAt(turn), id, beatKind: "outcome", ...overrides };
  }

  async function storeBeats(turnBeats: Record<string, unknown>): Promise<void> {
    await getSessionManager().mutate(sessionId, (state) => {
      state.worldState = { ...state.worldState, turnBeats };
    });
  }

  it("returns a turn's stored beats in order, and a turn without beats as its frame alone", async () => {
    await storeFrame(frameAt(1));
    const narration: GameFrame = { ...frameAt(2), beatKind: "narration" };
    await storeFrame(narration);
    await storeBeats({ "2": [beat(2, "beat-2a"), beat(2, "beat-2b"), narration] });

    const { frames, beats } = await history();
    expect(frames.map((f) => f.id)).toEqual(["frame-1", "frame-2"]);
    expect(Object.keys(beats).sort()).toEqual(["1", "2"]);
    expect(beats["1"]).toEqual([frames[0]]);
    expect(beats["2"]!.map((b) => b.id)).toEqual(["beat-2a", "beat-2b", "frame-2"]);
  });

  it("serves no beat with art pending", async () => {
    const pending = { url: null, status: "pending" as const };
    const frame: GameFrame = { ...frameAt(1), image: pending };
    await storeFrame(frame);
    await storeBeats({ "1": [beat(1, "beat-1a", { image: pending }), frame] });

    const { frames, beats } = await history();
    expect(frames.map((f) => f.image)).toEqual([NONE]);
    expect(beats["1"]!.map((b) => b.image)).toEqual([NONE, NONE]);
  });

  it("serves a turn whose stored beats are invalid as its frame alone, with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await storeFrame(frameAt(1));
      await storeFrame(frameAt(2));
      await storeBeats({ "1": [{ id: "broken" }], "2": [] });

      const { frames, beats } = await history();
      expect(beats["1"]).toEqual([frames[0]]);
      expect(beats["2"]).toEqual([frames[1]]);
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });

  it("leaves frames unchanged by stored beats", async () => {
    await storeFrame(frameAt(1));
    await storeFrame(frameAt(2));
    const before = (await history()).frames;
    await storeBeats({ "2": [beat(2, "beat-2a"), frameAt(2)] });
    expect((await history()).frames).toEqual(before);
  });
});

/** A request carrying `sessionId`'s identity cookie — GET /frame and GET /frame/history require one. */
async function sessionRequest(url: string, sessionId: string): Promise<Request> {
  const token = await issueSessionToken({
    sessionId,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return new Request(url, { headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` } });
}

describe("history auth", () => {
  const url = () => `http://localhost/api/sessions/${sessionId}/frame/history`;
  const params = () => ({ params: Promise.resolve({ sessionId }) });

  it("refuses a caller with no identity cookie with 401", async () => {
    await storeFrame(frameAt(1));
    const res = await getHistory(new Request(url()), params());
    expect(res.status).toBe(401);
    expect(await res.json()).not.toHaveProperty("frames");
  });

  it("refuses a cookie issued for a different session with 401", async () => {
    await storeFrame(frameAt(1));
    const res = await getHistory(await sessionRequest(url(), "some-other-session"), params());
    expect(res.status).toBe(401);
  });

  it("answers 401, not 404, for an unknown session without a cookie", async () => {
    const res = await getHistory(new Request("http://localhost/x"), {
      params: Promise.resolve({ sessionId: "no-such-session" }),
    });
    expect(res.status).toBe(401);
  });
});

describe("frame auth", () => {
  const url = () => `http://localhost/api/sessions/${sessionId}/frame`;
  const params = () => ({ params: Promise.resolve({ sessionId }) });

  it("refuses a caller with no identity cookie with a no-store 401", async () => {
    await storeFrame(frameAt(1));
    const res = await getFrame(new Request(url()), params());
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(await res.json()).toEqual({ error: "Not authenticated" });
  });

  it("refuses a cookie issued for a different session with a no-store 401", async () => {
    await storeFrame(frameAt(1));
    const res = await getFrame(await sessionRequest(url(), "some-other-session"), params());
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store, max-age=0");
  });

  it("answers 401, not 404, for an unknown session without a cookie", async () => {
    const res = await getFrame(new Request("http://localhost/x"), {
      params: Promise.resolve({ sessionId: "no-such-session" }),
    });
    expect(res.status).toBe(401);
  });

  it("serves the frame to a caller holding this session's cookie", async () => {
    await storeFrame(frameAt(1));
    const res = await getFrame(await sessionRequest(url(), sessionId), params());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const body = (await res.json()) as { frame: GameFrame; reviewToken: string };
    expect(body.frame).toMatchObject({ id: "frame-1", turn: 1 });
    expect(body.reviewToken).toMatch(/^session-revision:\d+$/);
  });
});
