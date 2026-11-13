/**
 * Validation + error-hardening tests for the world-generation routes
 * (/api/generate/start and /api/generate/run).
 *
 * Behavior under test:
 *   1. An unparseable JSON body returns 400 { error: "Invalid JSON body" }
 *      instead of falling through to the outer catch as a 500.
 *   2. An internal error thrown inside the handler returns a generic
 *      500 { error: "Internal server error", errorId } — the raw error
 *      message (which can carry SQLite errors, file paths, provider
 *      config) never reaches the client, only the server log.
 *   3. The /run background-workflow error path publishes a generic
 *      message + errorId to the progress stream, never the raw
 *      error.message.
 *   4. Two rapid /run POSTs for the same packId don't both invoke the
 *      workflow: the second is rejected with 409 while the first is
 *      still in flight, protecting the single per-packId progress
 *      publisher from a lifecycle race.
 *
 * Every storage / license / agent boundary is mocked so no real DB,
 * license store, or LangGraph workflow is touched.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Hoisted so the vi.mock factories below (which are themselves hoisted
// above the imports) can reference these stubs without a TDZ error.
const h = vi.hoisted(() => ({
  // @mythxengine/storage
  getDb: vi.fn(() => ({ transaction: (fn: () => void) => fn })),
  createWorldStub: vi.fn(),
  worldExists: vi.fn(() => true),
  getWorldMeta: vi.fn(() => ({ id: "pack-1" })),
  updateWorldGeneration: vi.fn(),
  // @mythxengine/license-store
  countQuotaConsumed: vi.fn(() => 0),
  setPackQuotaGate: vi.fn(),
  setPackStartInputHash: vi.fn(),
  getPackStartInputHash: vi.fn(() => null),
  // @/lib/license/server
  requireLicenseOrQuota: vi.fn(async () => ({ licensed: true })),
  isQuotaPass: vi.fn(() => false),
  requireLicense: vi.fn(async () => ({ licensed: true })),
  paymentRequiredResponse: vi.fn(),
  // @/server/eventBus
  publish: vi.fn(),
  // @mythxengine/agents
  workflowInvoke: vi.fn(async () => ({ phase: "error", error: "boom" })),
  registerProgressPublisher: vi.fn(),
  unregisterProgressPublisher: vi.fn(),
}));

vi.mock("@mythxengine/storage", () => ({
  getDb: h.getDb,
  createWorldStub: h.createWorldStub,
  worldExists: h.worldExists,
  getWorldMeta: h.getWorldMeta,
  updateWorldGeneration: h.updateWorldGeneration,
}));

vi.mock("@mythxengine/license-store", () => ({
  countQuotaConsumed: h.countQuotaConsumed,
  setPackQuotaGate: h.setPackQuotaGate,
  setPackStartInputHash: h.setPackStartInputHash,
  getPackStartInputHash: h.getPackStartInputHash,
}));

vi.mock("@/lib/license/server", () => ({
  requireLicenseOrQuota: h.requireLicenseOrQuota,
  isQuotaPass: h.isQuotaPass,
  FREE_QUOTAS: { generate_new_world: 1 },
  paymentRequiredResponse: h.paymentRequiredResponse,
  requireLicense: h.requireLicense,
}));

vi.mock("@/server/eventBus", () => ({
  getEventBus: () => ({ publish: h.publish, getSubscriberCount: () => 0 }),
  Channels: { worldGen: (id: string) => `worldgen:${id}` },
  EventTypes: { WORLDGEN_PROGRESS: "WORLDGEN_PROGRESS" },
  getActiveChannels: () => [],
}));

vi.mock("@mythxengine/agents", () => ({
  createWorldGenWorkflow: () => ({ invoke: h.workflowInvoke }),
  registerProgressPublisher: h.registerProgressPublisher,
  unregisterProgressPublisher: h.unregisterProgressPublisher,
  withWorldGenSpan: async (_id: string, _attrs: unknown, fn: () => Promise<unknown>) => fn(),
  withImageBakeSpan: async (_id: string, fn: (span: unknown) => Promise<unknown>) =>
    fn({ setAttributes: () => {}, setAttribute: () => {} }),
}));

vi.mock("@mythxengine/tools", () => ({
  generateWorldImagesTool: {
    handler: vi.fn(async () => ({ generated: 0, cached: 0, failed: 0 })),
  },
}));

vi.mock("@/lib/sqlite-tool-context", () => ({
  createSqliteToolContext: () => ({}),
}));

import { POST as startPOST } from "../start/route";
import { POST as runPOST } from "../run/route";

const SECRET_MESSAGE = "SQLITE_CANTOPEN /secret/path";

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function unparseableRequest(url: string): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Re-seat the default (happy-path) implementations clearAllMocks wiped.
  h.getDb.mockImplementation(() => ({ transaction: (fn: () => void) => fn }));
  h.worldExists.mockImplementation(() => true);
  h.getWorldMeta.mockImplementation(() => ({ id: "pack-1" }));
  h.countQuotaConsumed.mockImplementation(() => 0);
  h.getPackStartInputHash.mockImplementation(() => null);
  h.requireLicenseOrQuota.mockImplementation(async () => ({ licensed: true }));
  h.isQuotaPass.mockImplementation(() => false);
  h.requireLicense.mockImplementation(async () => ({ licensed: true }));
  h.workflowInvoke.mockImplementation(async () => ({ phase: "error", error: "boom" }));
  // Keep handler logs out of the test output; assertions read the spy.
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("/api/generate/start", () => {
  it("returns 400 { error: 'Invalid JSON body' } for an unparseable body", async () => {
    const res = await startPOST(unparseableRequest("http://localhost/api/generate/start"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON body" });
    // Never got as far as inserting a world stub.
    expect(h.createWorldStub).not.toHaveBeenCalled();
  });

  it("returns a generic 500 + errorId (no raw error) when a dependency throws", async () => {
    h.createWorldStub.mockImplementationOnce(() => {
      throw new Error(SECRET_MESSAGE);
    });

    const res = await startPOST(
      jsonRequest("http://localhost/api/generate/start", { campaignSeed: "a drowned harbor town" })
    );

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Internal server error");
    expect(typeof body.errorId).toBe("string");
    expect(body.errorId.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("SQLITE_CANTOPEN");
    expect(serialized).not.toContain("/secret/path");

    // Raw detail is kept in the server log, correlated by the errorId.
    const loggedWithError = (console.error as unknown as ReturnType<typeof vi.fn>).mock.calls.some(
      (args: unknown[]) =>
        args.includes(body.errorId) && args.some((a) => a instanceof Error && a.message === SECRET_MESSAGE)
    );
    expect(loggedWithError).toBe(true);
  });
});

describe("/api/generate/run", () => {
  it("returns 400 { error: 'Invalid JSON body' } for an unparseable body", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const res = await runPOST(unparseableRequest("http://localhost/api/generate/run"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid JSON body" });
  });

  it("returns a generic 500 + errorId (no raw error) when a dependency throws", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    h.worldExists.mockImplementationOnce(() => {
      throw new Error(SECRET_MESSAGE);
    });

    const res = await runPOST(
      jsonRequest("http://localhost/api/generate/run", {
        packId: "pack-1",
        campaignSeed: "a drowned harbor town",
      })
    );

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Internal server error");
    expect(typeof body.errorId).toBe("string");
    expect(body.errorId.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("SQLITE_CANTOPEN");
    expect(serialized).not.toContain("/secret/path");
  });

  it("background-workflow failure publishes a generic progress error, not the raw message", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    h.workflowInvoke.mockImplementationOnce(async () => {
      throw new Error(SECRET_MESSAGE);
    });

    const res = await runPOST(
      jsonRequest("http://localhost/api/generate/run", {
        packId: "pack-1",
        campaignSeed: "a drowned harbor town",
      })
    );
    // Generation is fire-and-forget; the route accepts immediately.
    expect(res.status).toBe(202);

    // Wait for the detached workflow run to reach its error publish.
    await vi.waitFor(() => {
      const errorCall = h.publish.mock.calls.find(
        ([, event]) => event?.payload?.phase === "error"
      );
      expect(errorCall).toBeTruthy();
    });

    const errorCall = h.publish.mock.calls.find(([, event]) => event?.payload?.phase === "error");
    const payload = (errorCall as [string, { payload: Record<string, unknown> }])[1].payload;

    expect(payload.message).toBe("Generation failed");
    expect(payload.error).toBe("Internal server error");
    expect(typeof payload.errorId).toBe("string");

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("SQLITE_CANTOPEN");
    expect(serialized).not.toContain("/secret/path");
  });

  it("rejects a concurrent duplicate /run for the same packId with 409", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");

    // Hold the first run inside the workflow so its in-flight guard stays
    // set while the second request arrives. A unique packId keeps this
    // test independent of any guard state left by sibling tests.
    const packId = "pack-concurrent";
    let releaseWorkflow!: () => void;
    const workflowGate = new Promise<void>((resolve) => {
      releaseWorkflow = resolve;
    });
    h.workflowInvoke.mockImplementationOnce(async () => {
      await workflowGate;
      return { phase: "error", error: "boom" };
    });

    const makeReq = () =>
      jsonRequest("http://localhost/api/generate/run", {
        packId,
        campaignSeed: "a drowned harbor town",
      });

    // First request is accepted and starts the (gated) background run.
    const first = await runPOST(makeReq());
    expect(first.status).toBe(202);

    // Second request arrives while the first run is still gated.
    const second = await runPOST(makeReq());
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({
      error: `Generation already in progress for '${packId}'`,
    });

    // Only the first request ever reached the workflow.
    expect(h.workflowInvoke).toHaveBeenCalledTimes(1);

    // Let the first run finish; its publisher is torn down and the guard
    // released so a later /run for this packId could proceed.
    releaseWorkflow();
    await vi.waitFor(() => {
      expect(h.unregisterProgressPublisher).toHaveBeenCalledWith(packId);
    });
  });
});
