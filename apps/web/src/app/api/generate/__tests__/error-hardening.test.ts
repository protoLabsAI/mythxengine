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
import { NextResponse } from "next/server";

// Hoisted so the vi.mock factories below (which are themselves hoisted
// above the imports) can reference these stubs without a TDZ error.
const h = vi.hoisted(() => ({
  // @mythxengine/storage
  getDb: vi.fn(() => ({ transaction: (fn: () => void) => fn })),
  createWorldStub: vi.fn(),
  worldExists: vi.fn(() => true),
  getWorldMeta: vi.fn<() => { id: string } | null>(() => ({ id: "pack-1" })),
  updateWorldGeneration: vi.fn(),
  // @mythxengine/license-store
  countQuotaConsumed: vi.fn(() => 0),
  setPackQuotaGate: vi.fn(),
  setPackStartInputHash: vi.fn(),
  getPackStartInputHash: vi.fn(() => null),
  // @/lib/license/server
  requireLicenseOrQuota: vi.fn<
    () => Promise<
      | { licensed: true }
      | { viaQuota: true; gate: "generate_new_world"; remaining: number }
      | NextResponse
    >
  >(async () => ({ licensed: true })),
  isQuotaPass: vi.fn(() => false),
  requireLicense: vi.fn(async () => ({ licensed: true })),
  paymentRequiredResponse: vi.fn<(gate: string) => Response | undefined>(),
  // @/server/eventBus
  publish: vi.fn(),
  // @mythxengine/agents
  workflowInvoke: vi.fn<
    () => Promise<{
      phase: string;
      error?: string;
      worldPack?: { meta: { name: string; contentCounts: Record<string, number> } };
    }>
  >(async () => ({ phase: "error", error: "boom" })),
  createWorldGenWorkflow: vi.fn(),
  bakeImages: vi.fn(async () => ({ generated: 0, cached: 0, failed: 0 })),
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
  createWorldGenWorkflow: h.createWorldGenWorkflow,
  registerProgressPublisher: h.registerProgressPublisher,
  unregisterProgressPublisher: h.unregisterProgressPublisher,
  withWorldGenSpan: async (_id: string, _attrs: unknown, fn: () => Promise<unknown>) => fn(),
  withImageBakeSpan: async (_id: string, fn: (span: unknown) => Promise<unknown>) =>
    fn({ setAttributes: () => {}, setAttribute: () => {} }),
}));

vi.mock("@mythxengine/tools", () => ({
  generateWorldImagesTool: {
    handler: h.bakeImages,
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
  vi.resetAllMocks();
  // Re-seat the default implementations after resetting each boundary.
  h.getDb.mockImplementation(() => ({ transaction: (fn: () => void) => fn }));
  h.bakeImages.mockResolvedValue({ generated: 0, cached: 0, failed: 0 });
  h.worldExists.mockImplementation(() => true);
  h.getWorldMeta.mockImplementation(() => ({ id: "pack-1" }));
  h.countQuotaConsumed.mockImplementation(() => 0);
  h.getPackStartInputHash.mockImplementation(() => null);
  h.requireLicenseOrQuota.mockImplementation(async () => ({ licensed: true }));
  h.isQuotaPass.mockImplementation(() => false);
  h.requireLicense.mockImplementation(async () => ({ licensed: true }));
  h.workflowInvoke.mockImplementation(async () => ({ phase: "error", error: "boom" }));
  h.createWorldGenWorkflow.mockImplementation(() => ({ invoke: h.workflowInvoke }));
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
        args.includes(body.errorId) &&
        args.some((a) => a instanceof Error && a.message === SECRET_MESSAGE)
    );
    expect(loggedWithError).toBe(true);
  });

  async function expectGeneric500(res: Response) {
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: unknown; errorId: unknown };
    expect(body.error).toBe("Internal server error");
    expect(body.errorId).toMatch(/^[0-9a-f-]{36}$/);
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("SQLITE_CANTOPEN");
    expect(serialized).not.toContain("/secret/path");
    expect(console.error).toHaveBeenCalledWith(
      "[generate/start] Error",
      body.errorId,
      expect.objectContaining({ message: SECRET_MESSAGE })
    );
  }

  it("returns a generic 500 + errorId when opening the db throws", async () => {
    h.getDb.mockImplementationOnce(() => {
      throw new Error(SECRET_MESSAGE);
    });

    const res = await startPOST(
      jsonRequest("http://localhost/api/generate/start", { campaignSeed: "a drowned harbor town" })
    );

    await expectGeneric500(res);
    expect(h.requireLicenseOrQuota).not.toHaveBeenCalled();
    expect(h.createWorldStub).not.toHaveBeenCalled();
  });

  it("returns a generic 500 + errorId when the license/quota gate throws", async () => {
    h.requireLicenseOrQuota.mockImplementationOnce(async () => {
      throw new Error(SECRET_MESSAGE);
    });

    const res = await startPOST(
      jsonRequest("http://localhost/api/generate/start", { campaignSeed: "a drowned harbor town" })
    );

    await expectGeneric500(res);
    expect(h.createWorldStub).not.toHaveBeenCalled();
  });

  it("returns the gate's denial response unchanged when license/quota is refused", async () => {
    h.requireLicenseOrQuota.mockImplementationOnce(async () =>
      NextResponse.json({ error: "payment_required", gate: "generate_new_world" }, { status: 402 })
    );

    const res = await startPOST(
      jsonRequest("http://localhost/api/generate/start", { campaignSeed: "a drowned harbor town" })
    );

    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({ error: "payment_required", gate: "generate_new_world" });
    expect(h.createWorldStub).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  describe("demo quota pass (re-check inside the transaction)", () => {
    const quotaPass = {
      viaQuota: true as const,
      gate: "generate_new_world" as const,
      remaining: 0,
    };
    // A db whose transaction() wrapper records whether the wrapped body
    // is running, so the quota re-check can be pinned inside it.
    let inTransaction = false;
    let consumedInTransaction: boolean[] = [];
    const db = {
      transaction: (fn: () => void) => () => {
        inTransaction = true;
        try {
          fn();
        } finally {
          inTransaction = false;
        }
      },
    };

    beforeEach(() => {
      inTransaction = false;
      consumedInTransaction = [];
      h.getDb.mockImplementation(() => db);
      h.requireLicenseOrQuota.mockImplementation(async () => quotaPass);
      h.isQuotaPass.mockImplementation(() => true);
      h.paymentRequiredResponse.mockImplementation((gate: string) =>
        Response.json({ error: "payment_required", gate }, { status: 402 })
      );
    });

    function consumedReturns(count: number) {
      h.countQuotaConsumed.mockImplementation(() => {
        consumedInTransaction.push(inTransaction);
        return count;
      });
    }

    it("returns 402 and inserts nothing when the quota was consumed by a racing request", async () => {
      // FREE_QUOTAS.generate_new_world is 1: one receipt already landed.
      consumedReturns(1);

      const res = await startPOST(
        jsonRequest("http://localhost/api/generate/start", {
          campaignSeed: "a drowned harbor town",
        })
      );

      expect(res.status).toBe(402);
      expect(await res.json()).toEqual({ error: "payment_required", gate: "generate_new_world" });
      expect(h.paymentRequiredResponse).toHaveBeenCalledWith("generate_new_world");
      expect(h.countQuotaConsumed).toHaveBeenCalledWith(db, "generate_new_world");
      expect(consumedInTransaction).toEqual([true]);
      expect(h.createWorldStub).not.toHaveBeenCalled();
      expect(h.setPackQuotaGate).not.toHaveBeenCalled();
      expect(h.setPackStartInputHash).not.toHaveBeenCalled();
      // A lost race is a paywall outcome, not an internal error.
      expect(console.error).not.toHaveBeenCalled();
    });

    it("returns 200 { packId } and stamps the quota receipt + input hash when a slot is free", async () => {
      consumedReturns(0);

      const res = await startPOST(
        jsonRequest("http://localhost/api/generate/start", {
          campaignSeed: "a drowned harbor town",
        })
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as { packId: unknown };
      expect(typeof body.packId).toBe("string");
      const packId = body.packId as string;
      expect(packId.length).toBeGreaterThan(0);

      expect(consumedInTransaction).toEqual([true]);
      expect(h.createWorldStub).toHaveBeenCalledWith(db, packId, "Generating...", {
        tier: "medium",
        status: "generating",
      });
      expect(h.setPackQuotaGate).toHaveBeenCalledWith(db, packId, "generate_new_world");
      expect(h.setPackStartInputHash).toHaveBeenCalledWith(db, packId, expect.any(String));
      expect(h.paymentRequiredResponse).not.toHaveBeenCalled();
    });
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
      const errorCall = h.publish.mock.calls.find(([, event]) => event?.payload?.phase === "error");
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

  it("unregisters the progress publisher when building the workflow throws", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const packId = "pack-workflow-build-fails";
    const buildError = new Error(SECRET_MESSAGE);
    h.createWorldGenWorkflow.mockImplementationOnce(() => {
      throw buildError;
    });

    const res = await runPOST(
      jsonRequest("http://localhost/api/generate/run", {
        packId,
        campaignSeed: "a drowned harbor town",
      })
    );
    expect(res.status).toBe(202);

    await vi.waitFor(() => {
      expect(h.unregisterProgressPublisher).toHaveBeenCalledWith(packId);
    });
    expect(h.registerProgressPublisher).toHaveBeenCalledWith(packId, expect.any(Function));
    expect(h.workflowInvoke).not.toHaveBeenCalled();

    // The run's own error path handled it: generic progress error + correlation id,
    // not an escaped rejection caught by the fire-and-forget backstop.
    const errors = h.publish.mock.calls.filter(([, event]) => event.payload.phase === "error");
    expect(errors).toHaveLength(1);
    const payload = errors[0]![1].payload;
    expect(payload).toMatchObject({
      message: "Generation failed",
      error: "Internal server error",
      errorId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(JSON.stringify(h.publish.mock.calls)).not.toContain("/secret/path");
    expect(console.error).toHaveBeenCalledWith(
      `[generate/run] Error in workflow ${packId}`,
      payload.errorId,
      buildError
    );
    expect(console.error).not.toHaveBeenCalledWith(
      "[generate/run] Background error:",
      expect.anything()
    );
  });

  describe("compiled-world persistence", () => {
    const packId = "pack-persistence";
    const worldPack = { meta: { name: "Drowned Harbor", contentCounts: { locations: 1 } } };
    const makeRequest = () =>
      jsonRequest("http://localhost/api/generate/run", {
        packId,
        campaignSeed: "a drowned harbor town",
      });

    beforeEach(() => {
      vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
      h.workflowInvoke.mockResolvedValue({ phase: "complete", worldPack });
    });

    async function runToCleanup() {
      expect((await runPOST(makeRequest())).status).toBe(202);
      await vi.waitFor(() => {
        expect(h.unregisterProgressPublisher).toHaveBeenCalledWith(packId);
      });
    }

    function expectGenericFailure(primaryError: Error) {
      const errors = h.publish.mock.calls.filter(([, event]) => event.payload.phase === "error");
      expect(errors).toHaveLength(1);
      const payload = errors[0]![1].payload;
      expect(payload).toMatchObject({
        message: "Generation failed",
        error: "Internal server error",
        errorId: expect.any(String),
      });
      expect(payload.errorId).toMatch(/^[0-9a-f-]{36}$/);
      expect(JSON.stringify(h.publish.mock.calls)).not.toContain("SQLITE");
      expect(JSON.stringify(h.publish.mock.calls)).not.toContain("/secret/path");
      expect(console.error).toHaveBeenCalledWith(
        `[generate/run] Error in workflow ${packId}`,
        payload.errorId,
        primaryError
      );
      expect(h.publish.mock.calls.map(([, event]) => event.payload.phase)).toEqual([
        "seed",
        "error",
      ]);
      expect(h.bakeImages).not.toHaveBeenCalled();
      return payload.errorId;
    }

    it.each([false, true])(
      "reports a compiled-write failure and permits retry (recovery write fails: %s)",
      async (recoveryFails) => {
        const primaryError = new Error(SECRET_MESSAGE);
        const secondaryError = new Error("SQLITE_BUSY /secret/path/recovery");
        h.updateWorldGeneration.mockImplementationOnce(() => {
          throw primaryError;
        });
        if (recoveryFails) {
          h.updateWorldGeneration.mockImplementationOnce(() => {
            throw secondaryError;
          });
        }

        await runToCleanup();
        const errorId = expectGenericFailure(primaryError);
        expect(h.updateWorldGeneration).toHaveBeenNthCalledWith(1, expect.anything(), packId, {
          status: "draft",
          compiled: JSON.stringify(worldPack),
        });
        expect(h.updateWorldGeneration).toHaveBeenNthCalledWith(2, expect.anything(), packId, {
          status: "generating",
          compiled: undefined,
        });
        if (recoveryFails) {
          expect(console.error).toHaveBeenCalledWith(
            `[generate/run] Failed to persist recovery status for ${packId}`,
            errorId,
            secondaryError
          );
        }
        expect(console.error).not.toHaveBeenCalledWith(
          "[generate/run] Background error:",
          expect.anything()
        );

        // Cleanup also releases the per-pack guard; the same inputs can retry.
        h.unregisterProgressPublisher.mockClear();
        await runToCleanup();
        expect(h.workflowInvoke).toHaveBeenCalledTimes(2);
        expect(h.publish.mock.calls.at(-1)?.[1].payload.phase).toBe("complete");
      }
    );

    it("does not complete when the durable row disappeared after request validation", async () => {
      h.getWorldMeta.mockReturnValue(null);
      await runToCleanup();
      expectGenericFailure(new Error(`Worlds doc not found: ${packId}`));
      expect(h.updateWorldGeneration).not.toHaveBeenCalled();
    });

    it.each([false, true])(
      "completes after saving the draft (image bake fails: %s)",
      async (bakeFails) => {
        h.bakeImages.mockImplementationOnce(async () => {
          if (bakeFails) throw new Error("Image provider unavailable");
          return { generated: 1, cached: 0, failed: 0 };
        });
        await runToCleanup();
        expect(h.bakeImages).toHaveBeenCalledTimes(1);
        expect(h.updateWorldGeneration).toHaveBeenCalledTimes(1);
        expect(h.updateWorldGeneration).toHaveBeenCalledWith(expect.anything(), packId, {
          status: "draft",
          compiled: JSON.stringify(worldPack),
        });
        expect(h.updateWorldGeneration.mock.invocationCallOrder[0]).toBeLessThan(
          h.bakeImages.mock.invocationCallOrder[0]!
        );
        expect(h.publish.mock.calls.map(([, event]) => event.payload.phase)).toEqual([
          "seed",
          "imagebake",
          "complete",
        ]);
        expect(h.publish.mock.calls.at(-1)?.[1].payload).toMatchObject({
          progress: 100,
          name: worldPack.meta.name,
          contentCounts: worldPack.meta.contentCounts,
        });
      }
    );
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
