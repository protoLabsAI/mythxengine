import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  inspect: vi.fn(),
  resolve: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock("@/lib/sqlite-tool-context", () => ({
  getFrameTurnRequestManager: () => ({
    inspectSessionRecovery: mocks.inspect,
    resolveSessionRecovery: mocks.resolve,
  }),
  getSessionManager: () => ({ get: mocks.getSession }),
}));

import { GET, POST } from "../route";

const params = { params: Promise.resolve({ sessionId: "s1" }) };
const hold = {
  sessionId: "s1",
  operationId: "opaque-operation",
  operationType: "push",
  errorCode: "SECRET_CODE",
  errorMessage: "raw provider secret",
  effectsMayHaveCommitted: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:01.000Z",
};
const live = {
  id: "frame-4",
  sessionId: "s1",
  turn: 4,
  sceneType: "exploration",
  location: "Harbor",
  image: { status: "none", url: null },
  narration: "Current state",
  party: [],
  clocks: [],
  actions: [],
  hints: [],
  allowFreeText: true,
};
const request = (body: unknown) =>
  new Request("http://localhost/api/sessions/s1/frame/recovery", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const review = {
  recoveryId: "opaque-operation",
  frameId: "frame-4",
  turn: 4,
  reviewed: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.inspect.mockResolvedValue(hold);
  mocks.getSession.mockResolvedValue({ worldState: { frameTurn: 4, lastFrame: live } });
  mocks.resolve.mockResolvedValue(true);
});

describe("frame session recovery", () => {
  it("returns only the safe, non-cacheable hold projection", async () => {
    const response = await GET(new Request("http://localhost/status"), params);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.json();
    expect(body).toEqual({
      recoveryRequired: true,
      recoveryId: "opaque-operation",
      operationType: "push",
      effectsMayHaveCommitted: true,
    });
    expect(JSON.stringify(body)).not.toMatch(/secret|errorCode|errorMessage|ownerToken/i);

    mocks.inspect.mockResolvedValueOnce(null);
    expect(await (await GET(new Request("http://localhost/status"), params)).json()).toEqual({
      recoveryRequired: false,
    });
  });

  it("requires an explicit, schema-valid review", async () => {
    const response = await POST(request({ ...review, reviewed: false }), params);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("rejects a stale hold id without clearing it", async () => {
    const response = await POST(request({ ...review, recoveryId: "old-operation" }), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "RECOVERY_CHANGED" });
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("requires the exact authoritative frame the player reviewed", async () => {
    for (const candidate of [
      { ...review, frameId: "frame-3" },
      { ...review, turn: 3 },
    ]) {
      const response = await POST(request(candidate), params);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_CHANGED" });
    }
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("clears only the matching hold after frame verification", async () => {
    const response = await POST(request(review), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ recoveryRequired: false, resolved: true });
    expect(mocks.resolve).toHaveBeenCalledWith("s1", "opaque-operation");
  });

  it("resolves a held opening turn whose projected frame id is ephemeral", async () => {
    mocks.getSession.mockResolvedValueOnce({ worldState: { frameTurn: 0 } });
    const response = await POST(
      request({ ...review, frameId: "frame-0-client-projection", turn: 0 }),
      params
    );
    expect(response.status).toBe(200);
    expect(mocks.resolve).toHaveBeenCalledWith("s1", "opaque-operation");
  });
});
