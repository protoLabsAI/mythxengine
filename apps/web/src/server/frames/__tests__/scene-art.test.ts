/**
 * Scene-art request tests.
 *
 * The contract this module owes the play surface: it must never fail a
 * turn; it marks the slot `pending` so the viewport pulses rather than
 * showing a hole; and every pending slot RESOLVES — `ready` when art
 * lands, `none` when it can't — in storage and on the event bus alike,
 * addressed by frame id and never over a slot that has already settled.
 * A slot nothing resolves pulses CONJURING forever (#716).
 *
 * Storage is a real SQLite session store in a temp file this test owns
 * (revision-checked, like production). The generator is a mock: no
 * network, no paid generation.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createEmptySession,
  type GameFrame,
  type SessionState,
  type ToolContext,
} from "@mythxengine/types";
import {
  createDatabase,
  getSessionState,
  initializeSchema,
  SqliteSessionManager,
  type Database,
} from "@mythxengine/storage";

const mocks = vi.hoisted(() => ({ handler: vi.fn(), publish: vi.fn() }));

vi.mock("@mythxengine/tools", () => ({
  generateSceneImageTool: {
    handler: (...args: unknown[]) => mocks.handler(...args),
  },
}));

vi.mock("../../eventBus", () => ({
  getEventBus: () => ({ publish: mocks.publish }),
  createEvent: (type: string, channel: string, payload: unknown) => ({ type, channel, payload }),
}));

const { FrameStreamEventTypes } = await import("../stream-events");
let requestSceneArt: (typeof import("../scene-art"))["requestSceneArt"];
let prefetchSceneArt: (typeof import("../scene-art"))["prefetchSceneArt"];

const SESSION = "s1";
/** What the tool hands back when pixelgen is unreachable: no image. */
const NO_IMAGE = { message: "Scene image generation failed — continuing without image." };
const BOUND_MS = 45_000;
const RETRY_WINDOW_MS = 5 * 60_000;

let dir: string;
let dbPath: string;
let db: Database;
let sessions: SqliteSessionManager;

beforeEach(async () => {
  mocks.handler.mockReset();
  mocks.publish.mockReset();
  // In-flight claims and the provider cool-down are process state; each
  // test gets a fresh copy of the module rather than inheriting them.
  vi.resetModules();
  ({ requestSceneArt, prefetchSceneArt } = await import("../scene-art"));

  dir = mkdtempSync(join(tmpdir(), "mythx-scene-art-"));
  dbPath = join(dir, "mythx.db");
  db = openDatabase(dbPath);
  initializeSchema(db);
  sessions = new SqliteSessionManager(db);
  await sessions.create(createEmptySession(SESSION, "Scene art fixture"));
});

afterEach(async () => {
  vi.useRealTimers();
  // A generation still settling would otherwise write to a closed database.
  await settle();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function openDatabase(path: string): Database {
  const connection = createDatabase(path);
  connection.exec("PRAGMA journal_mode = WAL");
  return connection;
}

function makeFrame(id: string, overrides: Partial<GameFrame> = {}): GameFrame {
  return {
    id,
    sessionId: SESSION,
    turn: 7,
    sceneType: "exploration",
    location: "The Sunken Stair",
    image: { url: null, status: "none" },
    narration: "The stair ends at a flooded landing.",
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
    ...overrides,
  };
}

/** The slice of ToolContext this module touches. */
const ctx = () => ({ sessions }) as unknown as ToolContext;

/** Append a frame the way the executor does: it becomes lastFrame too. */
async function storeFrame(frame: GameFrame, via: SqliteSessionManager = sessions): Promise<void> {
  await via.mutate(SESSION, (state) => {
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
async function playTurn(frame: GameFrame, locationId = "loc-stair") {
  const request = await requestSceneArt(ctx(), frame, {
    sessionId: SESSION,
    worldPackId: "pack",
    locationId,
  });
  await storeFrame(frame);
  request?.start();
  return request;
}

/** The session as committed to the database, past every cache. */
function stored(): { frameTurn?: number; lastFrame?: GameFrame; frameHistory: GameFrame[] } {
  const raw = getSessionState(db, SESSION);
  if (!raw) throw new Error("fixture session is gone");
  const world = (JSON.parse(raw) as SessionState).worldState;
  return {
    frameTurn: world.frameTurn as number | undefined,
    lastFrame: world.lastFrame as GameFrame | undefined,
    frameHistory: (world.frameHistory as GameFrame[] | undefined) ?? [],
  };
}

function storedImage(frameId: string): GameFrame["image"] | undefined {
  return stored().frameHistory.find((f) => f.id === frameId)?.image;
}

function published(type: string): unknown[] {
  return mocks.publish.mock.calls
    .map(([, event]) => event as { type: string; payload: unknown })
    .filter((event) => event.type === type)
    .map((event) => event.payload);
}

/** Lets the detached generation run to completion (real timers). */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

describe("requestSceneArt — deciding the slot", () => {
  it("leaves a frame that already has art alone", async () => {
    const frame = makeFrame("frame-7", { image: { url: "/art.png", status: "ready" } });

    const request = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: "loc",
    });

    expect(request).toBeNull();
    expect(frame.image).toEqual({ url: "/art.png", status: "ready" });
  });

  it("leaves the slot empty without a world pack or location to key generation off", async () => {
    const frame = makeFrame("frame-7");

    const noPack = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: null,
      locationId: "loc",
    });
    const noLocation = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: null,
    });

    expect(noPack).toBeNull();
    expect(noLocation).toBeNull();
    // "none", not "pending" — nothing would ever resolve a pending slot.
    expect(frame.image.status).toBe("none");
  });

  it("marks the slot pending up front but generates only once started", async () => {
    mocks.handler.mockImplementation(() => new Promise(() => {}));
    const frame = makeFrame("frame-7");

    const request = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: "loc-stair",
    });

    // The frame is stored as pending, so the POST never waits on art...
    expect(frame.image).toEqual({ url: null, status: "pending" });
    // ...and nothing runs until the frame is there to receive the outcome.
    expect(mocks.handler).not.toHaveBeenCalled();

    request?.start();
    expect(mocks.handler).toHaveBeenCalledTimes(1);
    expect(mocks.handler.mock.calls[0][0]).toEqual({
      sessionId: SESSION,
      locationId: "loc-stair",
    });
  });
});

describe("requestSceneArt — every pending slot resolves", () => {
  it("stores art that lands on the frame by id and announces it", async () => {
    mocks.handler.mockResolvedValue({ imageUrl: "/api/media/world/pack/stair.png" });
    const earlier = makeFrame("frame-6", { turn: 6 });
    await storeFrame(earlier);
    const target = makeFrame("frame-7");

    await playTurn(target);
    await settle();

    const ready = { url: "/api/media/world/pack/stair.png", status: "ready" };
    expect(stored().lastFrame?.image).toEqual(ready);
    expect(storedImage("frame-7")).toEqual(ready);
    // The neighbouring history entry is untouched.
    expect(storedImage("frame-6")).toEqual({ url: null, status: "none" });
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([
      { frameId: "frame-7", url: "/api/media/world/pack/stair.png" },
    ]);
    expect(published(FrameStreamEventTypes.IMAGE_UNAVAILABLE)).toEqual([]);
  });

  it("settles the turn's outcome beats with the narration beat that waited", async () => {
    mocks.handler.mockResolvedValue({ imageUrl: "/stair.png" });
    const target = makeFrame("frame-7", { beatKind: "narration" });
    const request = await requestSceneArt(ctx(), target, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: "loc-stair",
    });
    const outcome = { ...target, id: "frame-7-b0", beatKind: "outcome" as const, narration: "" };
    const other = makeFrame("frame-6", { turn: 6, image: { url: null, status: "pending" } });
    await storeFrame(target);
    await sessions.mutate(SESSION, (state) => {
      state.worldState = {
        ...state.worldState,
        turnBeats: { "6": [other], "7": [outcome, target] },
      };
    });
    request?.start();
    await settle();

    const raw = JSON.parse(getSessionState(db, SESSION)!) as SessionState;
    const turnBeats = raw.worldState.turnBeats as Record<string, GameFrame[]>;
    const ready = { url: "/stair.png", status: "ready" };
    expect(turnBeats["7"].map((beat) => beat.image)).toEqual([ready, ready]);
    // Another turn's beats are not this generation's to settle.
    expect(turnBeats["6"][0].image).toEqual({ url: null, status: "pending" });
  });

  it("resolves to none when the generator throws, in storage and on the bus", async () => {
    mocks.handler.mockRejectedValue(new Error("pixelgen unreachable"));
    const frame = makeFrame("frame-7");

    const request = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: "loc-stair",
    });
    await storeFrame(frame);
    // Nothing here can fail a turn.
    expect(() => request?.start()).not.toThrow();
    await settle();

    expect(stored().lastFrame?.image).toEqual({ url: null, status: "none" });
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    expect(published(FrameStreamEventTypes.IMAGE_UNAVAILABLE)).toEqual([{ frameId: "frame-7" }]);
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([]);
  });

  it("resolves to none when generation produces no image", async () => {
    mocks.handler.mockResolvedValue(NO_IMAGE);

    await playTurn(makeFrame("frame-7"));
    await settle();

    expect(stored().lastFrame?.image).toEqual({ url: null, status: "none" });
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    expect(published(FrameStreamEventTypes.IMAGE_UNAVAILABLE)).toEqual([{ frameId: "frame-7" }]);
  });

  it("resolves to none at the bound when generation never settles", async () => {
    vi.useFakeTimers();
    mocks.handler.mockImplementation(() => new Promise(() => {}));

    await playTurn(makeFrame("frame-7"));
    await vi.advanceTimersByTimeAsync(BOUND_MS - 1);
    expect(storedImage("frame-7")?.status).toBe("pending");

    await vi.advanceTimersByTimeAsync(1);
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    expect(published(FrameStreamEventTypes.IMAGE_UNAVAILABLE)).toEqual([{ frameId: "frame-7" }]);
  });
});

describe("requestSceneArt — when no image provider is usable", () => {
  it("ships later frames as none at once, then probes again after the retry window", async () => {
    vi.useFakeTimers();
    mocks.handler.mockResolvedValue(NO_IMAGE);

    await playTurn(makeFrame("frame-1", { turn: 1 }), "loc-a");
    await vi.advanceTimersByTimeAsync(0);
    expect(storedImage("frame-1")?.status).toBe("none");

    // A single failure is a blip; only a second failure pauses this session.
    await playTurn(makeFrame("frame-blip", { turn: 1 }), "loc-blip");
    await vi.advanceTimersByTimeAsync(0);

    // A different location, moments later: no pending pulse, no request
    // that is only going to fail the same way.
    const next = makeFrame("frame-2", { turn: 2 });
    const request = await playTurn(next, "loc-b");
    expect(request).toBeNull();
    expect(next.image).toEqual({ url: null, status: "none" });
    expect(mocks.handler).toHaveBeenCalledTimes(2);

    // A provider started mid-session is picked up without a restart.
    await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS);
    mocks.handler.mockResolvedValue({ imageUrl: "/art-c.png" });
    const later = makeFrame("frame-3", { turn: 3 });
    await playTurn(later, "loc-c");
    expect(later.image.status).toBe("pending");
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.handler).toHaveBeenCalledTimes(3);
    expect(storedImage("frame-3")).toEqual({ url: "/art-c.png", status: "ready" });
  });

  it("closes the window as soon as art lands, without waiting it out", async () => {
    // The clock never moves in this test, so the window can only close
    // because art landed, not because it ran out.
    vi.useFakeTimers();
    const artA = deferred<{ imageUrl?: string; message?: string }>();
    const artB = deferred<{ imageUrl?: string; message?: string }>();
    mocks.handler.mockReturnValueOnce(artA.promise).mockReturnValueOnce(artB.promise);
    await playTurn(makeFrame("frame-1", { turn: 1 }), "loc-a");
    await playTurn(makeFrame("frame-2", { turn: 2 }), "loc-b");

    // Two generations fail while an earlier request can still recover.
    artB.resolve(NO_IMAGE);
    await vi.advanceTimersByTimeAsync(0);
    mocks.handler.mockResolvedValue(NO_IMAGE);
    await playTurn(makeFrame("frame-blip", { turn: 2 }), "loc-blip");
    await vi.advanceTimersByTimeAsync(0);
    const shut = makeFrame("frame-3", { turn: 3 });
    expect(await playTurn(shut, "loc-c")).toBeNull();
    expect(shut.image).toEqual({ url: null, status: "none" });

    // The other generation, already in flight, lands: the provider works
    // after all.
    artA.resolve({ imageUrl: "/art-a.png" });
    await vi.advanceTimersByTimeAsync(0);
    expect(storedImage("frame-1")).toEqual({ url: "/art-a.png", status: "ready" });

    // Well inside the five minutes, the next location generates again.
    mocks.handler.mockResolvedValue({ imageUrl: "/art-d.png" });
    const next = makeFrame("frame-4", { turn: 4 });
    expect(await playTurn(next, "loc-d")).not.toBeNull();
    expect(next.image.status).toBe("pending");
    await vi.advanceTimersByTimeAsync(0);
    expect(storedImage("frame-4")).toEqual({ url: "/art-d.png", status: "ready" });
    expect(mocks.handler).toHaveBeenCalledTimes(4);
  });
});

describe("requestSceneArt — overlapping and late outcomes", () => {
  it("resolves a later frame that joined the same location's generation, once", async () => {
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise);

    await playTurn(makeFrame("frame-1", { turn: 1 }), "same-loc");
    await playTurn(makeFrame("frame-2", { turn: 2 }), "same-loc");
    expect(mocks.handler).toHaveBeenCalledTimes(1);

    art.resolve({ imageUrl: "/art.png" });
    await settle();

    // Both frames waited on the one generation, so both get its art — the
    // second is not left pulsing behind a claim it never heard back from.
    expect(storedImage("frame-1")).toEqual({ url: "/art.png", status: "ready" });
    expect(storedImage("frame-2")).toEqual({ url: "/art.png", status: "ready" });
    expect(stored().lastFrame?.id).toBe("frame-2");
    expect(stored().lastFrame?.image.status).toBe("ready");
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([
      { frameId: "frame-1", url: "/art.png" },
      { frameId: "frame-2", url: "/art.png" },
    ]);
  });

  it("never overwrites a newer turn, even one that commits while the outcome is stored", async () => {
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise);
    await playTurn(makeFrame("frame-7"));

    // Another writer on the same database — the MCP server is a separate
    // process — commits the next turn between the outcome's read and its
    // write. The write that follows is refused as stale; a blind save
    // would have lost the frame on retry, or the turn on success.
    const otherDb = openDatabase(dbPath);
    const otherProcess = new SqliteSessionManager(otherDb);
    const newer = makeFrame("frame-8", { turn: 8, narration: "The water rises." });
    const mutate = sessions.mutate.bind(sessions);
    let interfered = false;
    vi.spyOn(sessions, "mutate").mockImplementation((id, change) =>
      mutate(id, async (state) => {
        const next = await change(state);
        if (!interfered) {
          interfered = true;
          await storeFrame(newer, otherProcess);
        }
        return next;
      })
    );

    art.resolve({ imageUrl: "/art.png" });
    await settle();
    otherDb.close();

    const after = stored();
    expect(interfered).toBe(true);
    expect(after.frameTurn).toBe(8);
    expect(after.lastFrame).toEqual(newer);
    expect(after.frameHistory.map((f) => f.id)).toEqual(["frame-7", "frame-8"]);
    expect(storedImage("frame-7")).toEqual({ url: "/art.png", status: "ready" });
    expect(storedImage("frame-8")).toEqual(newer.image);
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([
      { frameId: "frame-7", url: "/art.png" },
    ]);
  });

  it("only resolves a slot that is still pending", async () => {
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise);
    await playTurn(makeFrame("frame-7"));

    // The slot settles by another route before this outcome lands.
    await sessions.mutate(SESSION, (state) => {
      const settled = (frame: GameFrame): GameFrame => ({
        ...frame,
        image: { url: null, status: "none" },
      });
      state.worldState.lastFrame = settled(state.worldState.lastFrame as GameFrame);
      state.worldState.frameHistory = (state.worldState.frameHistory as GameFrame[]).map(settled);
    });

    art.resolve({ imageUrl: "/late.png" });
    await settle();

    expect(stored().lastFrame?.image).toEqual({ url: null, status: "none" });
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([]);
  });

  it("drops a generation that outlived its bound instead of overwriting the none", async () => {
    vi.useFakeTimers();
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise);

    await playTurn(makeFrame("frame-7"));
    await vi.advanceTimersByTimeAsync(BOUND_MS);
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });

    art.resolve({ imageUrl: "/too-late.png" });
    await vi.advanceTimersByTimeAsync(0);

    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([]);
    expect(published(FrameStreamEventTypes.IMAGE_UNAVAILABLE)).toEqual([{ frameId: "frame-7" }]);
  });

  it("announces nothing for a frame that is no longer stored", async () => {
    mocks.handler.mockResolvedValue({ imageUrl: "/art.png" });
    const frame = makeFrame("frame-7");
    const request = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: "loc-stair",
    });
    // Only newer frames are stored — this one aged out of history. Its
    // art still lives in world media for the next projection to find.
    await storeFrame(makeFrame("frame-99", { turn: 99 }));

    request?.start();
    await settle();

    expect(stored().lastFrame?.image).toEqual({ url: null, status: "none" });
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("announces nothing when the session was deleted mid-generation", async () => {
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise);
    await playTurn(makeFrame("frame-7"));

    await sessions.delete(SESSION);
    art.resolve({ imageUrl: "/art.png" });
    await settle();

    expect(getSessionState(db, SESSION)).toBeNull();
    expect(mocks.publish).not.toHaveBeenCalled();
  });
});

it("rechecks cooldown for already pending frames and scopes it to the failing session", async () => {
  mocks.handler.mockResolvedValue(NO_IMAGE);
  const queued = makeFrame("queued");
  const request = await requestSceneArt(ctx(), queued, {
    sessionId: SESSION,
    worldPackId: "pack",
    locationId: "queued-loc",
  });
  await storeFrame(queued);
  await playTurn(makeFrame("fail-a"), "a");
  await settle();
  await playTurn(makeFrame("fail-b"), "b");
  await settle();
  expect(mocks.handler).toHaveBeenCalledTimes(2);
  request!.start();
  await settle();
  expect(mocks.handler).toHaveBeenCalledTimes(2);
  expect(storedImage("queued")?.status).toBe("none");
  expect(published(FrameStreamEventTypes.IMAGE_UNAVAILABLE)).toContainEqual({ frameId: "queued" });

  await sessions.create(createEmptySession("other", "Other session"));
  const elsewhere = makeFrame("other-frame", { sessionId: "other" });
  const independent = await requestSceneArt(ctx(), elsewhere, {
    sessionId: "other",
    worldPackId: "pack",
    locationId: "a",
  });
  await sessions.mutate("other", (state) => {
    state.worldState = { lastFrame: elsewhere, frameHistory: [elsewhere] };
  });
  mocks.handler.mockResolvedValue({ imageUrl: "/other.png" });
  expect(independent).not.toBeNull();
  independent!.start();
  await settle();
  expect(mocks.handler).toHaveBeenCalledTimes(3);
});

it("releases the generation claim before awaiting outcome storage", async () => {
  const art = deferred<{ imageUrl: string }>();
  mocks.handler.mockReturnValueOnce(art.promise).mockResolvedValue({ imageUrl: "/new.png" });
  await playTurn(makeFrame("first"), "same");
  const entered = deferred<void>();
  const release = deferred<void>();
  const original = sessions.mutate.bind(sessions);
  vi.spyOn(sessions, "mutate").mockImplementationOnce(async (id, change) => {
    entered.resolve();
    await release.promise;
    return original(id, change);
  });
  art.resolve({ imageUrl: "/first.png" });
  await entered.promise;
  try {
    await playTurn(makeFrame("during-write"), "same");
    expect(mocks.handler).toHaveBeenCalledTimes(2);
  } finally {
    release.resolve();
  }
  await settle();
  expect(storedImage("first")?.status).toBe("ready");
  expect(storedImage("during-write")?.status).toBe("ready");
});

it("contains storage failure and releases the claim for later frames", async () => {
  mocks.handler.mockResolvedValue({ imageUrl: "/art.png" });
  const frame = makeFrame("failed-store");
  const request = await requestSceneArt(ctx(), frame, {
    sessionId: SESSION,
    worldPackId: "pack",
    locationId: "same",
  });
  await storeFrame(frame);
  vi.spyOn(sessions, "mutate").mockRejectedValueOnce(new Error("storage unavailable"));
  request!.start();
  await settle();
  expect(storedImage("failed-store")?.status).toBe("pending");
  expect(mocks.publish).not.toHaveBeenCalled(); // page safety deadline covers this
  await playTurn(makeFrame("later"), "same");
  await settle();
  expect(mocks.handler).toHaveBeenCalledTimes(2);
  expect(storedImage("later")?.status).toBe("ready");
});

describe("prefetchSceneArt — art started before the frame commits", () => {
  const prefetch = (locationId: string | null = "loc-stair", worldPackId: string | null = "pack") =>
    prefetchSceneArt(ctx(), { sessionId: SESSION, worldPackId, locationId });

  it("ships finished prefetched art ready at commit, with one generation", async () => {
    mocks.handler.mockResolvedValue({ imageUrl: "/stair.png" });
    prefetch();
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(1);
    expect(mocks.handler.mock.calls[0][0]).toEqual({ sessionId: SESSION, locationId: "loc-stair" });

    const frame = makeFrame("frame-7");
    const request = await playTurn(frame);
    await settle();

    // No pending flash: the art is on the frame as it is stored.
    expect(request).toBeNull();
    expect(frame.image).toEqual({ url: "/stair.png", status: "ready" });
    expect(storedImage("frame-7")).toEqual({ url: "/stair.png", status: "ready" });
    expect(mocks.handler).toHaveBeenCalledTimes(1);
    // A second prefetch of the same location is remembered, not regenerated.
    prefetch();
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(1);
  });

  it("joins a prefetch still in flight and resolves the frame when it lands", async () => {
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise);
    prefetch();

    const frame = makeFrame("frame-7");
    const request = await playTurn(frame);
    expect(request).not.toBeNull();
    expect(frame.image).toEqual({ url: null, status: "pending" });
    expect(storedImage("frame-7")).toEqual({ url: null, status: "pending" });

    art.resolve({ imageUrl: "/stair.png" });
    await settle();

    expect(mocks.handler).toHaveBeenCalledTimes(1);
    expect(storedImage("frame-7")).toEqual({ url: "/stair.png", status: "ready" });
    expect(published(FrameStreamEventTypes.IMAGE_READY)).toEqual([
      { frameId: "frame-7", url: "/stair.png" },
    ]);
  });

  it("settles a frame marked pending before a prefetch finished, without regenerating", async () => {
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise);
    prefetch();

    // The slot is decided while the prefetch runs...
    const frame = makeFrame("frame-7");
    const request = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: "loc-stair",
    });
    expect(frame.image.status).toBe("pending");
    // ...and the prefetch lands before the frame is stored and started.
    art.resolve({ imageUrl: "/stair.png" });
    await settle();
    await storeFrame(frame);
    request?.start();
    await settle();

    expect(mocks.handler).toHaveBeenCalledTimes(1);
    expect(storedImage("frame-7")).toEqual({ url: "/stair.png", status: "ready" });
  });

  it("leaves the turn unaffected when the prefetch fails: the frame settles to none", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.handler.mockRejectedValue(new Error("pixelgen down"));
    expect(() => prefetch()).not.toThrow();
    await settle();
    expect(error).toHaveBeenCalled();
    // Nothing was stored or announced for a prefetch with no frame.
    expect(mocks.publish).not.toHaveBeenCalled();

    // The same turn's commit settles on that failure: one generation, the
    // slot `none` from the start, and the session's cooldown still shut.
    const frame = makeFrame("frame-7");
    const request = await playTurn(frame);
    await settle();

    expect(request).toBeNull();
    expect(frame.image).toEqual({ url: null, status: "none" });
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    expect(mocks.handler).toHaveBeenCalledTimes(1);
    // Another location still generates: one failure did not open the cooldown.
    mocks.handler.mockResolvedValue({ imageUrl: "/hall.png" });
    const elsewhere = makeFrame("frame-hall");
    await playTurn(elsewhere, "loc-hall");
    expect(elsewhere.image.status).toBe("pending");
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(2);
    expect(storedImage("frame-hall")).toEqual({ url: "/hall.png", status: "ready" });
    error.mockRestore();
  });

  it("skips a second prefetch of a location whose prefetch just failed", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.handler.mockRejectedValue(new Error("pixelgen down"));
    prefetch();
    await settle();
    // set_party_location back to the same place within the turn.
    prefetch();
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("settles a frame marked pending while a prefetch was failing, without regenerating", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise.then(() => Promise.reject(new Error("boom"))));
    prefetch();
    const frame = makeFrame("frame-7");
    const request = await requestSceneArt(ctx(), frame, {
      sessionId: SESSION,
      worldPackId: "pack",
      locationId: "loc-stair",
    });
    expect(frame.image.status).toBe("pending");
    // The prefetch fails before the frame is stored and started.
    art.resolve({ imageUrl: "unused" });
    await settle();
    await storeFrame(frame);
    request?.start();
    await settle();

    expect(mocks.handler).toHaveBeenCalledTimes(1);
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    error.mockRestore();
  });

  it("retries a failed prefetch's location on a later turn", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.handler.mockRejectedValueOnce(new Error("pixelgen down"));
    prefetch();
    await settle();
    await playTurn(makeFrame("frame-1", { turn: 1 }));
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(1);
    expect(storedImage("frame-1")).toEqual({ url: null, status: "none" });

    // The next turn: the commit spent the failure, so this generates again.
    mocks.handler.mockResolvedValue({ imageUrl: "/stair.png" });
    const next = makeFrame("frame-2", { turn: 2 });
    await playTurn(next);
    expect(next.image.status).toBe("pending");
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(2);
    expect(storedImage("frame-2")).toEqual({ url: "/stair.png", status: "ready" });
    error.mockRestore();
  });

  it("retries a failed prefetch's location once the short window has passed", async () => {
    vi.useFakeTimers();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.handler.mockRejectedValueOnce(new Error("pixelgen down"));
    prefetch();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.handler).toHaveBeenCalledTimes(1);

    // No commit consumed the failure; the window alone lets it go.
    await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS);
    mocks.handler.mockResolvedValue({ imageUrl: "/stair.png" });
    prefetch();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.handler).toHaveBeenCalledTimes(2);

    const frame = makeFrame("frame-9", { turn: 9 });
    expect(await playTurn(frame)).toBeNull();
    expect(frame.image).toEqual({ url: "/stair.png", status: "ready" });
    error.mockRestore();
  });

  it("joins a failing prefetch still in flight and settles the frame to none", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const art = deferred<{ imageUrl: string }>();
    mocks.handler.mockReturnValue(art.promise.then(() => Promise.reject(new Error("boom"))));
    prefetch();
    const frame = makeFrame("frame-7");
    await playTurn(frame);
    art.resolve({ imageUrl: "unused" });
    await settle();

    expect(mocks.handler).toHaveBeenCalledTimes(1);
    expect(storedImage("frame-7")).toEqual({ url: null, status: "none" });
    error.mockRestore();
  });

  describe("remembered art and the location's current world media", () => {
    type MediaEntry = { id: string; filename: string; role?: string };
    let media: MediaEntry[];
    const worldMedia = {
      listByEntity: vi.fn(async (packId: string, entityType: string, entityId: string) =>
        packId === "pack" && entityType === "location" && entityId === "loc-stair" ? media : []
      ),
      save: vi.fn(),
    };
    const mediaCtx = () => ({ sessions, worldMedia }) as unknown as ToolContext;
    const OLD_URL = "/api/media/world/pack/scene_old.png";
    const NEW_URL = "/api/media/world/pack/scene_new.png";

    async function prefetchAndCommit(frameId: string) {
      prefetchSceneArt(mediaCtx(), {
        sessionId: SESSION,
        worldPackId: "pack",
        locationId: "loc-stair",
      });
      await settle();
      const frame = makeFrame(frameId);
      const request = await requestSceneArt(mediaCtx(), frame, {
        sessionId: SESSION,
        worldPackId: "pack",
        locationId: "loc-stair",
      });
      await storeFrame(frame);
      request?.start();
      await settle();
      return { frame, request };
    }

    beforeEach(() => {
      worldMedia.listByEntity.mockClear();
      // The prefetch saved its art to world media, as generateAndSave does.
      media = [{ id: "old", filename: "scene_old.png", role: "scene" }];
      mocks.handler.mockResolvedValueOnce({ imageUrl: OLD_URL });
    });

    it("ships remembered art while world media still holds it", async () => {
      const { frame, request } = await prefetchAndCommit("frame-7");
      expect(request).toBeNull();
      expect(frame.image).toEqual({ url: OLD_URL, status: "ready" });
      expect(worldMedia.listByEntity).toHaveBeenCalledWith("pack", "location", "loc-stair");
      expect(mocks.handler).toHaveBeenCalledTimes(1);
    });

    it("drops remembered art whose world media was removed", async () => {
      await prefetchAndCommit("frame-1");
      media = [];
      mocks.handler.mockResolvedValue({ imageUrl: "/api/media/world/pack/scene_regen.png" });

      const frame = makeFrame("frame-2", { turn: 8 });
      const request = await requestSceneArt(mediaCtx(), frame, {
        sessionId: SESSION,
        worldPackId: "pack",
        locationId: "loc-stair",
      });
      expect(frame.image).toEqual({ url: null, status: "pending" });
      await storeFrame(frame);
      request?.start();
      await settle();

      expect(mocks.handler).toHaveBeenCalledTimes(2);
      expect(storedImage("frame-2")).toEqual({
        url: "/api/media/world/pack/scene_regen.png",
        status: "ready",
      });
    });

    it("drops remembered art that newer world media replaced", async () => {
      await prefetchAndCommit("frame-1");
      media = [...media, { id: "new", filename: "scene_new.png", role: "scene" }];
      // The tool finds the replacement as its stored copy.
      mocks.handler.mockResolvedValue({ imageUrl: NEW_URL });

      const frame = makeFrame("frame-2", { turn: 8 });
      const request = await requestSceneArt(mediaCtx(), frame, {
        sessionId: SESSION,
        worldPackId: "pack",
        locationId: "loc-stair",
      });
      expect(frame.image.url).not.toBe(OLD_URL);
      await storeFrame(frame);
      request?.start();
      await settle();
      expect(storedImage("frame-2")).toEqual({ url: NEW_URL, status: "ready" });
    });

    it("drops remembered art when the world-media check fails", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      await prefetchAndCommit("frame-1");
      worldMedia.listByEntity.mockRejectedValueOnce(new Error("disk gone"));
      mocks.handler.mockResolvedValue({ imageUrl: OLD_URL });

      const frame = makeFrame("frame-2", { turn: 8 });
      await requestSceneArt(mediaCtx(), frame, {
        sessionId: SESSION,
        worldPackId: "pack",
        locationId: "loc-stair",
      });
      expect(frame.image).toEqual({ url: null, status: "pending" });
      error.mockRestore();
    });
  });

  it("does nothing without a world pack or location, or while the session cools down", async () => {
    prefetch(null);
    prefetch("loc-stair", null);
    expect(mocks.handler).not.toHaveBeenCalled();

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.handler.mockResolvedValue(NO_IMAGE);
    await playTurn(makeFrame("f1", { turn: 1 }), "a");
    await settle();
    await playTurn(makeFrame("f2", { turn: 2 }), "b");
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(2);

    prefetch("c");
    await settle();
    expect(mocks.handler).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
