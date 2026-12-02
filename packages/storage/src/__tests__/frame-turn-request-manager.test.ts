import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptySession } from "@mythxengine/types";
import { createDatabase, type Database } from "../sqlite/connection.js";
import { initializeSchema } from "../sqlite/schema.js";
import {
  SessionWriteFenceError,
  SqliteSessionManager,
} from "../managers/sqlite-session-manager.js";
import {
  FrameTurnLedgerError,
  FrameTurnRequestManager,
} from "../managers/frame-turn-request-manager.js";

describe("FrameTurnRequestManager", () => {
  let db: Database;
  let now: number;
  let ledger: FrameTurnRequestManager;

  beforeEach(() => {
    db = createDatabase(":memory:");
    initializeSchema(db);
    db.prepare(
      `
      INSERT INTO sessions (id, name, state, created_at, updated_at)
      VALUES ('s1', 'One', '{}', '2026-01-01', '2026-01-01'),
             ('s2', 'Two', '{}', '2026-01-01', '2026-01-01')
    `
    ).run();
    now = Date.parse("2026-01-01T00:00:00.000Z");
    ledger = new FrameTurnRequestManager(db, {
      maxQueuedPerSession: 2,
      leaseMs: 1_000,
      now: () => now,
    });
  });

  afterEach(() => db.close());

  const register = (
    requestId: string,
    sessionId = "s1",
    inputHash = `hash-${requestId}`,
    ownerToken = "host"
  ) => ledger.register({ requestId, sessionId, inputHash, expectedTurn: 3, ownerToken });
  const review = (recoveryId: string) => ({
    sessionId: "s1",
    recoveryId,
    reviewToken: "session-revision:0",
    frameId: "frame-0-projected",
    turn: 0,
  });

  it("deduplicates immutable request identity and rejects collisions", async () => {
    expect((await register("r1")).kind).toBe("created");
    expect((await register("r1")).kind).toBe("duplicate");
    await expect(register("r1", "s1", "different")).rejects.toMatchObject<FrameTurnLedgerError>({
      code: "REQUEST_ID_CONFLICT",
    });
  });

  it("enforces a FIFO per-session lock and a bounded visible queue", async () => {
    await register("r1");
    expect((await ledger.tryClaim("r1", "host")).kind).toBe("acquired");
    now += 1;
    await register("r2");
    now += 1;
    await register("r3");
    await expect(register("r4")).rejects.toMatchObject<FrameTurnLedgerError>({
      code: "QUEUE_FULL",
    });

    expect(await ledger.tryClaim("r2", "host")).toMatchObject({ kind: "queued", position: 2 });
    expect(await ledger.tryClaim("r3", "host")).toMatchObject({ kind: "queued", position: 3 });

    await ledger.complete("r1", "host", { id: "frame-4", turn: 4 });
    expect((await ledger.tryClaim("r2", "host")).kind).toBe("acquired");
    expect(await ledger.tryClaim("r3", "host")).toMatchObject({ kind: "queued", position: 2 });

    // Locks are per session; another profile can run at the same time.
    await register("other", "s2");
    expect((await ledger.tryClaim("other", "host")).kind).toBe("acquired");
  });

  it("shares the durable session lock with deterministic frame mutations", async () => {
    expect(
      await ledger.tryAcquireSessionLock({
        sessionId: "s1",
        operationId: "push-1",
        ownerToken: "push-host",
      })
    ).toBe(true);
    expect(
      await ledger.tryAcquireSessionLock({
        sessionId: "s1",
        operationId: "push-2",
        ownerToken: "other-host",
      })
    ).toBe(false);

    await register("r1");
    expect(await ledger.tryClaim("r1", "host")).toMatchObject({ kind: "queued", position: 2 });
    expect(await ledger.releaseSessionLock("push-1", "push-host")).toBe(true);
    expect((await ledger.tryClaim("r1", "host")).kind).toBe("acquired");
  });

  it("returns a completed frame for a transport retry without executing again", async () => {
    await register("r1");
    await ledger.tryClaim("r1", "host");
    await ledger.complete("r1", "host", { id: "frame-4", turn: 4 });

    const duplicate = await register("r1");
    expect(duplicate).toMatchObject({
      kind: "duplicate",
      request: { status: "completed", frame: { id: "frame-4", turn: 4 } },
    });
  });

  it("moves an abandoned active request to recovery instead of replaying it", async () => {
    await register("crashed", "s1", "hash-crashed", "dead-host");
    await ledger.tryClaim("crashed", "dead-host");
    await register("next", "s1", "hash-next", "live-host");
    now += 1_001;
    await expect(ledger.tryClaim("next", "live-host")).rejects.toMatchObject({
      code: "SESSION_RECOVERY_REQUIRED",
    });

    expect(await ledger.get("crashed")).toMatchObject({
      status: "recovery_required",
      errorCode: "HOST_INTERRUPTED",
      effectsMayHaveCommitted: true,
    });
    expect(await ledger.get("next")).toMatchObject({
      status: "cancelled",
      errorCode: "SESSION_RECOVERY_REQUIRED",
      effectsMayHaveCommitted: false,
    });
    await expect(register("later", "s1", "hash-later", "live-host")).rejects.toMatchObject({
      code: "SESSION_RECOVERY_REQUIRED",
    });
  });

  it("atomically fences session writes after an active lease expires", async () => {
    db.prepare("UPDATE sessions SET state = ? WHERE id = 's1'").run(
      JSON.stringify(createEmptySession("s1", "One"))
    );
    const sessions = new SqliteSessionManager(db);
    await register("stale", "s1", "hash-stale", "old-host");
    await ledger.tryClaim("stale", "old-host");
    const stale = await sessions.get("s1");
    expect(stale).not.toBeNull();
    stale!.metadata.name = "stale owner write";

    now += 1_001;
    await expect(register("probe", "s1", "hash-probe", "new-host")).rejects.toMatchObject({
      code: "SESSION_RECOVERY_REQUIRED",
    });
    await expect(
      sessions.saveFenced(stale!, {
        sessionId: "s1",
        operationId: "stale",
        ownerToken: "old-host",
      })
    ).rejects.toBeInstanceOf(SessionWriteFenceError);

    sessions.invalidate("s1");
    expect((await sessions.get("s1"))?.metadata.name).toBe("One");
    await expect(ledger.complete("stale", "old-host", { turn: 4 })).rejects.toMatchObject({
      code: "CLAIM_LOST",
    });
  });

  const requestRow = (requestId: string) =>
    db
      .prepare(
        `SELECT status, heartbeat_at, updated_at FROM frame_turn_requests WHERE request_id = ?`
      )
      .get(requestId);

  it("heartbeats an active request and its session lock", async () => {
    await register("r1");
    expect((await ledger.tryClaim("r1", "host")).kind).toBe("acquired");
    const before = requestRow("r1");
    now += 500;

    expect(await ledger.heartbeat("r1", "host")).toBe(true);

    const after = requestRow("r1");
    expect(after).toMatchObject({ status: "active" });
    expect(after).not.toEqual(before);
    const lock = db
      .prepare(`SELECT heartbeat_at FROM frame_session_locks WHERE operation_id = ?`)
      .get("r1");
    expect(lock).toEqual({ heartbeat_at: (after as { heartbeat_at: unknown }).heartbeat_at });
    // The bumped lease keeps the claim alive past the original expiry.
    now += 600;
    await register("r2");
    expect(await ledger.tryClaim("r2", "host")).toMatchObject({ kind: "queued", position: 2 });
    // A different owner cannot heartbeat the claim.
    expect(await ledger.heartbeat("r1", "intruder")).toBe(false);
  });

  it("does not heartbeat a queued request and leaves its row unchanged", async () => {
    await register("r1");
    await ledger.tryClaim("r1", "host");
    now += 1;
    await register("r2");
    expect(await ledger.tryClaim("r2", "host")).toMatchObject({ kind: "queued", position: 2 });
    const before = requestRow("r2");
    now += 100;

    expect(await ledger.heartbeat("r2", "host")).toBe(false);

    expect(requestRow("r2")).toEqual(before);
    expect(before).toMatchObject({ status: "queued" });
  });

  const lockRow = (requestId: string) =>
    db.prepare(`SELECT * FROM frame_session_locks WHERE operation_id = ?`).get(requestId);

  it("changes nothing when the claimed request's session lock is gone", async () => {
    await register("r1");
    expect((await ledger.tryClaim("r1", "host")).kind).toBe("acquired");
    db.prepare(`DELETE FROM frame_session_locks WHERE operation_id = ?`).run("r1");
    const before = requestRow("r1");
    now += 500;

    expect(await ledger.heartbeat("r1", "host")).toBe(false);

    expect(requestRow("r1")).toEqual(before);
    expect(before).toMatchObject({ status: "active" });
  });

  it("changes nothing when the claimed request's session lock is quarantined", async () => {
    await register("r1");
    expect((await ledger.tryClaim("r1", "host")).kind).toBe("acquired");
    db.prepare(
      `UPDATE frame_session_locks SET status = 'recovery_required' WHERE operation_id = ?`
    ).run("r1");
    const beforeRequest = requestRow("r1");
    const beforeLock = lockRow("r1");
    now += 500;

    expect(await ledger.heartbeat("r1", "host")).toBe(false);

    expect(requestRow("r1")).toEqual(beforeRequest);
    expect(lockRow("r1")).toEqual(beforeLock);
    expect(beforeLock).toMatchObject({ status: "recovery_required" });
  });

  it("heartbeats push leases and quarantines an abandoned push", async () => {
    expect(
      await ledger.tryAcquireSessionLock({
        sessionId: "s1",
        operationId: "push-old",
        ownerToken: "push-host",
        operationType: "push",
      })
    ).toBe(true);
    now += 900;
    expect(await ledger.heartbeatSessionLock("push-old", "push-host")).toBe(true);
    now += 900;
    expect(
      await ledger.tryAcquireSessionLock({
        sessionId: "s1",
        operationId: "push-race",
        ownerToken: "other-host",
        operationType: "push",
      })
    ).toBe(false);

    now += 1_001;
    await expect(
      ledger.tryAcquireSessionLock({
        sessionId: "s1",
        operationId: "push-next",
        ownerToken: "other-host",
        operationType: "push",
      })
    ).rejects.toMatchObject({ code: "SESSION_RECOVERY_REQUIRED" });
    expect(await ledger.inspectSessionRecovery("s1")).toMatchObject({
      operationId: "push-old",
      operationType: "push",
      effectsMayHaveCommitted: true,
    });
    expect(await ledger.heartbeatSessionLock("push-old", "push-host")).toBe(false);
    expect(await ledger.releaseSessionLock("push-old", "push-host")).toBe(false);
  });

  it("rejects an in-flight tool result after its owner is fenced", async () => {
    await register("paused-tool", "s1", "hash-tool", "old-host");
    await ledger.tryClaim("paused-tool", "old-host");
    let finish!: (value: { applied: boolean }) => void;
    const mutation = new Promise<{ applied: boolean }>((resolve) => {
      finish = resolve;
    });
    const result = ledger.runTool({
      requestId: "paused-tool",
      ownerToken: "old-host",
      toolCallId: "tool-paused",
      toolName: "advance_time",
      inputHash: "tool-input",
      run: () => mutation,
    });
    await vi.waitFor(() => {
      const row = db
        .prepare(
          "SELECT status FROM frame_turn_tool_calls WHERE request_id = ? AND tool_call_id = ?"
        )
        .get("paused-tool", "tool-paused") as { status: string };
      expect(row.status).toBe("started");
    });

    now += 1_001;
    await expect(register("probe", "s1", "probe", "new-host")).rejects.toMatchObject({
      code: "SESSION_RECOVERY_REQUIRED",
    });
    finish({ applied: true });
    await expect(result).rejects.toMatchObject({ code: "CLAIM_LOST" });
    expect(await ledger.get("paused-tool")).toMatchObject({ status: "recovery_required" });
  });

  it("inspects expiry and queue position transactionally without crossing sessions", async () => {
    await register("active");
    await ledger.tryClaim("active", "host");
    now += 1;
    await register("waiting");
    expect(await ledger.inspect("waiting", "s1")).toMatchObject({
      request: { status: "queued" },
      queuePosition: 2,
    });
    expect(await ledger.inspect("waiting", "s2")).toBeNull();

    now += 1_001;
    expect(await ledger.inspect("active", "s1")).toMatchObject({
      request: {
        status: "recovery_required",
        effectsMayHaveCommitted: true,
      },
    });
    expect(await ledger.inspect("waiting", "s1")).toMatchObject({
      request: { status: "cancelled", effectsMayHaveCommitted: false },
    });
  });

  it("requires the matching hold id to deliberately resolve recovery", async () => {
    await register("stale", "s1", "hash-stale", "old-host");
    await ledger.tryClaim("stale", "old-host");
    now += 1_001;

    expect(await ledger.inspectSessionRecovery("s1")).toMatchObject({
      sessionId: "s1",
      operationId: "stale",
      operationType: "turn",
      effectsMayHaveCommitted: true,
    });
    await expect(register("blocked", "s1", "hash-blocked", "new-host")).rejects.toMatchObject({
      code: "SESSION_RECOVERY_REQUIRED",
    });

    expect(await ledger.resolveSessionRecovery(review("wrong-hold"))).toBe("recovery_changed");
    expect(await ledger.resolveSessionRecovery({ ...review("stale"), turn: 1 })).toBe(
      "frame_changed"
    );
    expect(await ledger.inspectSessionRecovery("s1")).toMatchObject({ operationId: "stale" });
    expect(await ledger.resolveSessionRecovery(review("stale"))).toBe("resolved");
    expect(await ledger.resolveSessionRecovery(review("stale"))).toBe("recovery_changed");
    expect(await ledger.inspectSessionRecovery("s1")).toBeNull();
    expect(await ledger.get("stale")).toMatchObject({
      status: "cancelled",
      errorCode: "RECOVERY_REVIEWED",
      effectsMayHaveCommitted: true,
    });
    await expect(register("allowed", "s1", "hash-allowed", "new-host")).resolves.toMatchObject({
      kind: "created",
    });
    await expect(ledger.complete("stale", "old-host", { turn: 4 })).rejects.toMatchObject({
      code: "CLAIM_LOST",
    });
  });

  it("resolves a push hold without requiring a turn request row", async () => {
    await ledger.tryAcquireSessionLock({
      sessionId: "s1",
      operationId: "uncertain-push",
      ownerToken: "push-host",
      operationType: "push",
    });
    now += 1_001;
    expect(await ledger.inspectSessionRecovery("s1")).toMatchObject({
      operationId: "uncertain-push",
      operationType: "push",
    });
    await expect(ledger.resolveSessionRecovery(review("uncertain-push"))).resolves.toBe("resolved");
    expect(await ledger.inspectSessionRecovery("s1")).toBeNull();
  });

  it("resolves an opening-turn hold with no frame only while no frame is committed", async () => {
    const holdPush = async (operationId: string) => {
      await ledger.tryAcquireSessionLock({
        sessionId: "s1",
        operationId,
        ownerToken: "push-host",
        operationType: "push",
      });
      now += 1_001;
    };
    const revision = () =>
      (db.prepare("SELECT revision FROM sessions WHERE id = 's1'").get() as { revision: number })
        .revision;
    const opening = (recoveryId: string) => ({
      sessionId: "s1",
      recoveryId,
      reviewToken: `session-revision:${revision()}`,
      frameId: null,
      turn: 0,
    });

    await holdPush("opening-hold");
    await expect(
      ledger.resolveSessionRecovery({ ...opening("opening-hold"), turn: 1 })
    ).resolves.toBe("frame_changed");
    await expect(ledger.resolveSessionRecovery(opening("opening-hold"))).resolves.toBe("resolved");
    expect(await ledger.inspectSessionRecovery("s1")).toBeNull();

    db.prepare("UPDATE sessions SET state = ? WHERE id = 's1'").run(
      JSON.stringify({ worldState: { frameTurn: 0, frameHistory: [{ id: "frame-1", turn: 1 }] } })
    );
    await holdPush("committed-hold");
    await expect(ledger.resolveSessionRecovery(opening("committed-hold"))).resolves.toBe(
      "frame_changed"
    );

    db.prepare("UPDATE sessions SET state = ? WHERE id = 's1'").run(
      JSON.stringify({ worldState: { frameTurn: 1, lastFrame: { id: "frame-1", turn: 1 } } })
    );
    await expect(ledger.resolveSessionRecovery(opening("committed-hold"))).resolves.toBe(
      "frame_changed"
    );
    expect(await ledger.inspectSessionRecovery("s1")).toMatchObject({
      operationId: "committed-hold",
    });
  });

  it("removes an orphaned queued request without claiming mutation effects", async () => {
    await register("orphan", "s1", "hash-orphan", "dead-host");
    now += 1_001;
    await register("next", "s1", "hash-next", "live-host");

    expect(await ledger.get("orphan")).toMatchObject({
      status: "cancelled",
      errorCode: "QUEUE_HOST_LOST",
      effectsMayHaveCommitted: false,
    });
    expect((await ledger.tryClaim("next", "live-host")).kind).toBe("acquired");
  });

  it("deduplicates completed tool calls and blocks uncertain mutations", async () => {
    await register("r1");
    await ledger.tryClaim("r1", "host");
    const mutate = vi.fn(async () => ({ applied: true }));
    const call = {
      requestId: "r1",
      ownerToken: "host",
      toolCallId: "call-1",
      toolName: "advance_time",
      inputHash: "tool-input",
      run: mutate,
    };
    await expect(ledger.runTool(call)).resolves.toEqual({ applied: true });
    await expect(ledger.runTool(call)).resolves.toEqual({ applied: true });
    expect(mutate).toHaveBeenCalledTimes(1);

    const uncertain = vi.fn(async () => {
      throw new Error("connection lost after write");
    });
    await expect(
      ledger.runTool({ ...call, toolCallId: "call-2", inputHash: "second", run: uncertain })
    ).rejects.toThrow("connection lost after write");
    expect(await ledger.get("r1")).toMatchObject({
      status: "recovery_required",
      errorCode: "TOOL_OUTCOME_UNCERTAIN",
      effectsMayHaveCommitted: true,
    });
    await expect(
      ledger.runTool({ ...call, toolCallId: "call-2", inputHash: "second", run: uncertain })
    ).rejects.toMatchObject<FrameTurnLedgerError>({ code: "CLAIM_LOST" });
    expect(uncertain).toHaveBeenCalledTimes(1);
  });

  it("cancels before execution without claiming effects", async () => {
    await register("r1");
    expect(
      await ledger.settle("r1", "host", "cancelled", {
        code: "REQUEST_ABORTED",
        message: "The player left before this turn started.",
        effectsMayHaveCommitted: false,
      })
    ).toBe(true);
    expect(await ledger.get("r1")).toMatchObject({
      status: "cancelled",
      effectsMayHaveCommitted: false,
    });
    await expect(ledger.tryClaim("r1", "host")).rejects.toMatchObject<FrameTurnLedgerError>({
      code: "CLAIM_LOST",
    });
  });
});
