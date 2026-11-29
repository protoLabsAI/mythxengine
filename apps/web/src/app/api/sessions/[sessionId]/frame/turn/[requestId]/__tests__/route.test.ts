import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameFrame } from "@mythxengine/types";

const mocks = vi.hoisted(() => ({ inspect: vi.fn(), requireSession: vi.fn() }));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getFrameTurnRequestManager: () => ({ inspect: mocks.inspect }),
}));
vi.mock("@/lib/session-auth", () => ({ requireSession: mocks.requireSession }));

import { GET } from "../route";

const params = (sessionId = "s1", requestId = "r1") => ({
  params: Promise.resolve({ sessionId, requestId }),
});

const frame: GameFrame = {
  id: "frame-4",
  sessionId: "s1",
  turn: 4,
  sceneType: "exploration",
  location: "Harbor",
  image: { status: "none", url: null },
  narration: "The harbor wakes.",
  party: [],
  clocks: [],
  revealedClockIds: [],
  leadsRevealed: [],
  actions: [],
  hints: [],
  allowFreeText: true,
};

function record(status: string, extra: Record<string, unknown> = {}) {
  return {
    requestId: "r1",
    sessionId: "s1",
    inputHash: "secret-input-hash",
    expectedTurn: 3,
    status,
    ownerToken: "secret-owner",
    errorCode: "SECRET_CODE",
    errorMessage: "raw provider secret",
    effectsMayHaveCommitted: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:01.000Z",
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({ identity: { sessionId: "s1", isHost: true } });
});

describe("frame request recovery status", () => {
  it.each([
    ["queued", "in_progress", { queuePosition: 2 }],
    ["active", "in_progress", {}],
    ["recovery_required", "unknown", { effectsMayHaveCommitted: true }],
    ["failed", "failed", {}],
    ["cancelled", "failed", {}],
    ["cancelled", "reconciled", { errorCode: "RECOVERY_REVIEWED", effectsMayHaveCommitted: true }],
  ])("projects %s as a safe %s outcome", async (status, outcome, extra) => {
    mocks.inspect.mockResolvedValue({ request: record(status, extra), ...extra });
    const response = await GET(new Request("http://localhost/status"), params());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const json = await response.json();
    expect(json).toMatchObject({ requestId: "r1", status, outcome, expectedTurn: 3 });
    expect(JSON.stringify(json)).not.toMatch(/secret|inputHash|ownerToken|errorMessage|errorCode/i);
  });

  it("includes only a schema-valid completed frame and its beats", async () => {
    const beats = [{ ...frame, id: "frame-4-b0", beatKind: "outcome", narration: "" }, frame];
    mocks.inspect.mockResolvedValue({ request: record("completed", { frame: { frame, beats } }) });
    const valid = await GET(new Request("http://localhost/status"), params());
    expect(await valid.json()).toMatchObject({ outcome: "committed", frame, beats });

    mocks.inspect.mockResolvedValue({
      request: record("completed", { frame: { frame: { turn: 4 }, beats } }),
    });
    const invalid = await GET(new Request("http://localhost/status"), params());
    expect(await invalid.json()).not.toHaveProperty("frame");

    // A bare frame is not a turn result: the ledger stores frame + beats.
    mocks.inspect.mockResolvedValue({ request: record("completed", { frame }) });
    const bare = await GET(new Request("http://localhost/status"), params());
    expect(await bare.json()).not.toHaveProperty("frame");

    const foreignFrame = { ...frame, sessionId: "another-session" };
    mocks.inspect.mockResolvedValue({
      request: record("completed", { frame: { frame: foreignFrame, beats: [foreignFrame] } }),
    });
    const foreign = await GET(new Request("http://localhost/status"), params());
    expect(await foreign.json()).not.toHaveProperty("frame");
  });

  it("returns a stored rethink result with its frame and no beats", async () => {
    mocks.inspect.mockResolvedValue({
      request: record("completed", { frame: { rethink: true, frame } }),
    });
    const rethink = await GET(new Request("http://localhost/status"), params());
    const json = await rethink.json();
    expect(json).toMatchObject({ outcome: "committed", rethink: true, frame });
    expect(json).not.toHaveProperty("beats");

    const foreignFrame = { ...frame, sessionId: "another-session" };
    mocks.inspect.mockResolvedValue({
      request: record("completed", { frame: { rethink: true, frame: foreignFrame } }),
    });
    const foreign = await GET(new Request("http://localhost/status"), params());
    const foreignJson = await foreign.json();
    expect(foreignJson).not.toHaveProperty("frame");
    expect(foreignJson).not.toHaveProperty("rethink");

    // A rethink carrying beats is neither shape: both schemas are strict.
    mocks.inspect.mockResolvedValue({
      request: record("completed", { frame: { rethink: true, frame, beats: [frame] } }),
    });
    const mixed = await GET(new Request("http://localhost/status"), params());
    expect(await mixed.json()).not.toHaveProperty("frame");
  });

  it("returns the same non-cacheable 404 for missing and wrong-session requests", async () => {
    mocks.inspect.mockResolvedValue(null);
    for (const value of [params(), params("wrong-session")]) {
      const response = await GET(new Request("http://localhost/status"), value);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.json()).toEqual({ error: "Frame request not found" });
    }
  });
});
