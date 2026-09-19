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
  const request = requestArt(frame);
  expect(frame.image.status).toBe("pending");
  await storeFrame(frame);
  request?.start();
}

/** Everything a reloaded page reads: GET /frame, then GET /frame/history. */
async function reload(): Promise<{ live: GameFrame; history: GameFrame[]; reviewToken: string }> {
  const base = `http://localhost/api/sessions/${sessionId}/frame`;
  const params = () => ({ params: Promise.resolve({ sessionId }) });
  const live = await getFrame(new Request(base), params());
  const past = await getHistory(new Request(`${base}/history`), params());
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
    requestArt(stranded);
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
