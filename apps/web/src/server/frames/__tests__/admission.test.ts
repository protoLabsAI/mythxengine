import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptySession } from "@mythxengine/types";
import { FrameRequestError, withFrameMutation } from "../admission";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  turn: vi.fn(),
  push: vi.fn(),
  remember: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getSessionManager: () => ({ get: mocks.get }),
}));
vi.mock("@/server/frames/executor", () => ({ runFrameTurn: mocks.turn }));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: mocks.remember }));
vi.mock("@/server/frames/push", () => ({
  runFramePush: mocks.push,
  FramePushError: class extends Error {},
}));
import { POST as turn } from "@/app/api/sessions/[sessionId]/frame/turn/route";
import { POST as push } from "@/app/api/sessions/[sessionId]/frame/push/route";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function request(body: unknown): Request {
  return new Request("http://localhost/api/frame", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
const params = (sessionId = "s1") => ({ params: Promise.resolve({ sessionId }) });
const intent = { text: "Look around", expectedTurn: 3 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (id: string) => ({
    ...createEmptySession(id, "Test"),
    worldState: { frameTurn: 3 },
  }));
  mocks.turn.mockResolvedValue({ id: "next-frame", turn: 4 });
  mocks.push.mockResolvedValue({ id: "current-frame", turn: 3 });
});

describe("frame mutation HTTP admission", () => {
  it("excludes another turn and a push while one turn owns the session", async () => {
    const started = deferred<void>();
    const finish = deferred<{ id: string; turn: number }>();
    mocks.turn.mockImplementationOnce(() => {
      started.resolve();
      return finish.promise;
    });
    const first = turn(request(intent), params());
    await started.promise;
    try {
      for (const response of [
        await turn(request(intent), params()),
        await push(request({ frameId: "current-frame" }), params()),
      ]) {
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "FRAME_BUSY" });
      }
      expect(mocks.turn).toHaveBeenCalledTimes(1);
      expect(mocks.push).not.toHaveBeenCalled();
      expect((await turn(request(intent), params("s2"))).status).toBe(200);
    } finally {
      finish.resolve({ id: "next-frame", turn: 4 });
      expect((await first).status).toBe(200);
    }
  });

  it("excludes a turn and second push while a push owns the session", async () => {
    const started = deferred<void>();
    const finish = deferred<object>();
    mocks.push.mockImplementationOnce(() => {
      started.resolve();
      return finish.promise;
    });
    const first = push(request({ frameId: "current-frame" }), params());
    await started.promise;
    try {
      expect((await turn(request(intent), params())).status).toBe(409);
      expect((await push(request({ frameId: "current-frame" }), params())).status).toBe(409);
      expect(mocks.turn).not.toHaveBeenCalled();
      expect(mocks.push).toHaveBeenCalledExactlyOnceWith("s1", "current-frame");
    } finally {
      finish.resolve({ id: "current-frame" });
      await first;
    }
    expect((await turn(request(intent), params())).status).toBe(200);
  });

  it("rejects obsolete turn numbers before executor side effects", async () => {
    const response = await turn(request({ ...intent, expectedTurn: 2 }), params());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "FRAME_STALE" });
    expect(mocks.turn).not.toHaveBeenCalled();
    expect((await turn(request(intent), params())).status).toBe(200);
  });

  it("accepts the initial turn only at revision zero and trims input", async () => {
    mocks.get.mockResolvedValue(createEmptySession("s1", "Fresh"));
    expect((await turn(request({ text: "  Begin  ", expectedTurn: 0 }), params())).status).toBe(
      200
    );
    expect(mocks.turn).toHaveBeenCalledExactlyOnceWith("s1", { text: "Begin" });
  });

  it("returns 404 for a missing session without invoking the executor", async () => {
    mocks.get.mockResolvedValue(null);
    expect((await turn(request(intent), params())).status).toBe(404);
    expect(mocks.turn).not.toHaveBeenCalled();
  });

  it.each([
    null,
    {},
    { text: "look" },
    { ...intent, text: "   " },
    { ...intent, expectedTurn: -1 },
    { ...intent, expectedTurn: 1.5 },
    { ...intent, expectedTurn: "3" },
    { ...intent, extra: true },
  ])("rejects invalid turn requests before admission: %j", async (body) => {
    expect((await turn(request(body), params())).status).toBe(400);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.turn).not.toHaveBeenCalled();
  });

  it.each([null, {}, { frameId: "" }, { frameId: "id", extra: true }])(
    "requires an explicit frame id for pushes: %j",
    async (body) => {
      expect((await push(request(body), params())).status).toBe(400);
      expect(mocks.push).not.toHaveBeenCalled();
    }
  );

  it("releases admission when execution or session loading rejects", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.turn.mockRejectedValueOnce(new Error("synthetic failure"));
      expect((await turn(request(intent), params())).status).toBe(500);
      mocks.get.mockRejectedValueOnce(new Error("synthetic read failure"));
      expect((await turn(request(intent), params())).status).toBe(500);
      expect((await turn(request(intent), params())).status).toBe(200);
    } finally {
      log.mockRestore();
    }
  });

  it("schedules one frame-memory pass per committed turn, and none otherwise", async () => {
    // The pass pages what the new frame sealed. It is keyed on the frame
    // (server/frames/memory.ts), but the route is where "committed" is
    // known, so the route is what decides whether a pass runs at all.
    expect((await turn(request(intent), params())).status).toBe(200);
    expect(mocks.remember).toHaveBeenCalledExactlyOnceWith("s1");

    // A retried request for the same turn is stale by then; so is a
    // rejected, failed or invalid one. None of them committed a frame.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.get.mockImplementation(async (id: string) => ({
        ...createEmptySession(id, "Test"),
        worldState: { frameTurn: 4 },
      }));
      expect((await turn(request(intent), params())).status).toBe(409);
      mocks.get.mockResolvedValueOnce(null);
      expect((await turn(request({ ...intent, expectedTurn: 4 }), params())).status).toBe(404);
      mocks.turn.mockRejectedValueOnce(new Error("synthetic failure"));
      expect((await turn(request({ ...intent, expectedTurn: 4 }), params())).status).toBe(500);
      expect((await turn(request({ text: "   ", expectedTurn: 4 }), params())).status).toBe(400);
      expect((await push(request({ frameId: "current-frame" }), params())).status).toBe(200);
    } finally {
      log.mockRestore();
    }
    expect(mocks.remember).toHaveBeenCalledTimes(1);
  });

  it("retains ownership across separately loaded module instances", async () => {
    const finish = deferred<void>();
    const owner = withFrameMutation("reload-session", () => finish.promise);
    vi.resetModules();
    const reloaded = await import("../admission");
    try {
      await expect(
        reloaded.withFrameMutation("reload-session", async () => {})
      ).rejects.toMatchObject({ code: "FRAME_BUSY" });
    } finally {
      finish.resolve();
      await owner;
    }
    await expect(reloaded.withFrameMutation("reload-session", async () => "ok")).resolves.toBe(
      "ok"
    );
    expect(new FrameRequestError("busy", 409, "FRAME_BUSY").status).toBe(409);
  });
});
