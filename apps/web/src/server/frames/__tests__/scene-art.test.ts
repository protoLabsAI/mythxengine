/**
 * Scene-art request tests.
 *
 * The contract this module owes the play surface: it must never fail a
 * turn, it must flip the slot to `pending` so the viewport shows the
 * CONJURING pulse rather than a hole, and a late image must patch the
 * frame it belongs to rather than whatever is on screen when it lands.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { GameFrame } from "@mythxengine/types";

const handler = vi.fn();
const publish = vi.fn();

vi.mock("@mythxengine/tools", () => ({
  generateSceneImageTool: {
    handler: (...args: unknown[]) => handler(...args),
  },
}));

vi.mock("../../eventBus", () => ({
  getEventBus: () => ({ publish }),
  createEvent: (type: string, channel: string, payload: unknown) => ({ type, channel, payload }),
}));

const { requestSceneArt } = await import("../scene-art");
const { FrameStreamEventTypes } = await import("../stream-events");

function makeFrame(overrides: Partial<GameFrame> = {}): GameFrame {
  return {
    id: "frame-7-abc",
    sessionId: "s1",
    turn: 7,
    sceneType: "exploration",
    location: "The Sunken Stair",
    image: { url: null, status: "none" },
    narration: "The stair ends at a flooded landing.",
    party: [],
    clocks: [],
    actions: [],
    allowFreeText: true,
    hints: [],
    ...overrides,
  } as GameFrame;
}

/** Minimal ToolContext double — only `sessions` is exercised. */
function makeCtx(session: Record<string, unknown> | null) {
  const saved: Record<string, unknown>[] = [];
  return {
    ctx: {
      sessions: {
        get: vi.fn().mockResolvedValue(session),
        save: vi.fn().mockImplementation(async (s: Record<string, unknown>) => {
          saved.push(s);
        }),
      },
    },
    saved,
  };
}

/** Lets the detached generation promise settle. */
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  handler.mockReset();
  publish.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("requestSceneArt — when it declines to act", () => {
  it("no-ops when the frame already has art", () => {
    const frame = makeFrame({ image: { url: "/art.png", status: "ready" } });
    const { ctx } = makeCtx(null);

    requestSceneArt(ctx as never, frame, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc",
    });

    expect(handler).not.toHaveBeenCalled();
    expect(frame.image).toEqual({ url: "/art.png", status: "ready" });
  });

  it("no-ops without a world pack or location to key generation off", () => {
    const frame = makeFrame();
    const { ctx } = makeCtx(null);

    requestSceneArt(ctx as never, frame, {
      sessionId: "s1",
      worldPackId: null,
      locationId: "loc",
    });
    requestSceneArt(ctx as never, frame, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: null,
    });

    expect(handler).not.toHaveBeenCalled();
    // Left as "none" — the surface collapses the viewport rather than
    // pulsing forever for art that was never requested.
    expect(frame.image.status).toBe("none");
  });
});

describe("requestSceneArt — the happy path", () => {
  it("flips the slot to pending immediately and returns without awaiting art", () => {
    handler.mockImplementation(() => new Promise(() => {})); // never resolves
    const frame = makeFrame();
    const { ctx } = makeCtx(null);

    requestSceneArt(ctx as never, frame, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc-hangs",
    });

    // Synchronously observable — the POST must not wait on generation.
    expect(frame.image).toEqual({ url: null, status: "pending" });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0]).toMatchObject({
      sessionId: "s1",
      locationId: "loc-hangs",
      quality: "lightning",
    });
  });

  it("patches the stored frame by id and announces the image", async () => {
    handler.mockResolvedValue({ imageUrl: "/api/media/world/pack/stair.png" });
    const other = makeFrame({ id: "frame-6-zzz", turn: 6 });
    const target = makeFrame();
    const session = {
      worldState: { lastFrame: target, frameHistory: [other, target] },
    };
    const { ctx, saved } = makeCtx(session);

    requestSceneArt(ctx as never, target, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc-stair",
    });
    await settle();

    expect(saved).toHaveLength(1);
    const world = saved[0].worldState as {
      lastFrame: GameFrame;
      frameHistory: GameFrame[];
    };
    expect(world.lastFrame.image).toEqual({
      url: "/api/media/world/pack/stair.png",
      status: "ready",
    });
    // The matching history entry is patched; its neighbour is untouched.
    expect(world.frameHistory[1].image.status).toBe("ready");
    expect(world.frameHistory[0].image.status).toBe("none");

    expect(publish).toHaveBeenCalledTimes(1);
    const event = publish.mock.calls[0][1];
    expect(event.type).toBe(FrameStreamEventTypes.IMAGE_READY);
    expect(event.payload).toEqual({
      frameId: "frame-7-abc",
      url: "/api/media/world/pack/stair.png",
    });
  });

  it("does not queue a second generation while one is in flight for the location", async () => {
    let release: (v: unknown) => void = () => {};
    handler.mockImplementation(() => new Promise((r) => (release = r)));

    const first = makeFrame({ id: "frame-1-aaa" });
    const second = makeFrame({ id: "frame-2-bbb" });
    const { ctx } = makeCtx(null);

    requestSceneArt(ctx as never, first, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "same-loc",
    });
    requestSceneArt(ctx as never, second, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "same-loc",
    });

    expect(handler).toHaveBeenCalledTimes(1);
    // The second frame still pulses rather than showing an empty slot.
    expect(second.image).toEqual({ url: null, status: "pending" });

    release({ imageUrl: "/art.png" });
    await settle();
  });
});

describe("requestSceneArt — failure never reaches the player as an error", () => {
  it("swallows a throwing generator, leaving the frame pending", async () => {
    handler.mockRejectedValue(new Error("pixelgen unreachable"));
    const frame = makeFrame();
    const { ctx, saved } = makeCtx({ worldState: { lastFrame: frame, frameHistory: [frame] } });

    expect(() =>
      requestSceneArt(ctx as never, frame, {
        sessionId: "s1",
        worldPackId: "pack",
        locationId: "loc-fail",
      })
    ).not.toThrow();
    await settle();

    expect(frame.image).toEqual({ url: null, status: "pending" });
    expect(saved).toHaveLength(0);
    expect(publish).not.toHaveBeenCalled();
  });

  it("announces nothing when generation returns no url", async () => {
    handler.mockResolvedValue({ message: "backend disabled" });
    const frame = makeFrame();
    const { ctx, saved } = makeCtx({ worldState: { lastFrame: frame, frameHistory: [frame] } });

    requestSceneArt(ctx as never, frame, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc-empty",
    });
    await settle();

    expect(saved).toHaveLength(0);
    expect(publish).not.toHaveBeenCalled();
  });

  it("announces nothing when the frame has aged out of history", async () => {
    handler.mockResolvedValue({ imageUrl: "/art.png" });
    const frame = makeFrame();
    // Session holds only newer frames — the art still lives in world
    // media, so the next projection picks it up; nothing to broadcast.
    const { ctx, saved } = makeCtx({
      worldState: { lastFrame: makeFrame({ id: "frame-99-new" }), frameHistory: [] },
    });

    requestSceneArt(ctx as never, frame, {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc-aged",
    });
    await settle();

    expect(saved).toHaveLength(0);
    expect(publish).not.toHaveBeenCalled();
  });
});

describe("requestSceneArt — the in-flight claim is bounded", () => {
  it("releases a location whose generation never settles, so a later turn retries", async () => {
    vi.useFakeTimers();
    handler.mockImplementation(() => new Promise(() => {}));
    const { ctx } = makeCtx(null);

    requestSceneArt(ctx as never, makeFrame(), {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc-wedged",
    });
    expect(handler).toHaveBeenCalledTimes(1);

    // Still claimed before the bound elapses.
    requestSceneArt(ctx as never, makeFrame(), {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc-wedged",
    });
    expect(handler).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(120_000);

    // Bound elapsed — the next turn in this location tries again rather
    // than pulsing forever behind a key nothing will ever release.
    requestSceneArt(ctx as never, makeFrame(), {
      sessionId: "s1",
      worldPackId: "pack",
      locationId: "loc-wedged",
    });
    expect(handler).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
