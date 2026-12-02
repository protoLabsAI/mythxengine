/** Durable frame-turn admission and tool-operation ledger (#665). */
import type { Database, Statement } from "../sqlite/connection.js";

export type FrameTurnRequestStatus =
  | "queued"
  | "active"
  | "completed"
  | "failed"
  | "cancelled"
  | "recovery_required";

export interface FrameTurnRequestRecord {
  requestId: string;
  sessionId: string;
  inputHash: string;
  expectedTurn: number;
  status: FrameTurnRequestStatus;
  ownerToken?: string;
  frame?: unknown;
  errorCode?: string;
  errorMessage?: string;
  effectsMayHaveCommitted: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface FrameTurnRequestInspection {
  request: FrameTurnRequestRecord;
  /** One-based queue position including the active session owner. */
  queuePosition?: number;
}

/** Internal durable hold details. HTTP callers must project this safely. */
export interface FrameSessionRecoveryHold {
  sessionId: string;
  operationId: string;
  operationType: "turn" | "push";
  errorCode?: string;
  errorMessage?: string;
  effectsMayHaveCommitted: boolean;
  createdAt: string;
  updatedAt: string;
}

export type FrameSessionRecoveryResolution =
  | "resolved"
  | "recovery_changed"
  | "frame_changed"
  | "session_changed"
  | "session_not_found";

export type FrameTurnRegisterResult =
  | { kind: "created"; request: FrameTurnRequestRecord }
  | { kind: "duplicate"; request: FrameTurnRequestRecord };

export type FrameTurnClaimResult =
  | { kind: "acquired"; request: FrameTurnRequestRecord }
  | { kind: "queued"; request: FrameTurnRequestRecord; position: number };

/** Thrown inside {@link FrameTurnRequestManager.heartbeat} to roll back a partial lease extension. */
class HeartbeatMissed extends Error {}

export class FrameTurnLedgerError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "REQUEST_ID_CONFLICT"
      | "QUEUE_FULL"
      | "CLAIM_LOST"
      | "SESSION_RECOVERY_REQUIRED"
  ) {
    super(message);
    this.name = "FrameTurnLedgerError";
  }
}

interface RequestRow {
  request_id: string;
  session_id: string;
  input_hash: string;
  expected_turn: number;
  status: string;
  owner_token: string | null;
  frame_json: string | null;
  error_code: string | null;
  error_message: string | null;
  effects_may_have_committed: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface ToolRow {
  tool_name: string;
  input_hash: string;
  status: string;
  result_json: string | null;
}

function parseJson(value: string | null): unknown {
  if (value == null) return undefined;
  return JSON.parse(value) as unknown;
}

function requestOf(row: RequestRow): FrameTurnRequestRecord {
  return {
    requestId: row.request_id,
    sessionId: row.session_id,
    inputHash: row.input_hash,
    expectedTurn: row.expected_turn,
    status: row.status as FrameTurnRequestStatus,
    ownerToken: row.owner_token ?? undefined,
    frame: parseJson(row.frame_json),
    errorCode: row.error_code ?? undefined,
    errorMessage: row.error_message ?? undefined,
    effectsMayHaveCommitted: row.effects_may_have_committed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at ?? undefined,
  };
}

export interface FrameTurnRequestManagerOptions {
  maxQueuedPerSession?: number;
  leaseMs?: number;
  now?: () => number;
}

/**
 * SQLite is the arbiter, rather than process memory: BEGIN IMMEDIATE plus the
 * partial unique index makes admission safe across web workers and restarts.
 */
export class FrameTurnRequestManager {
  readonly #db: Database;
  readonly #maxQueued: number;
  readonly #leaseMs: number;
  readonly #now: () => number;
  readonly #get: Statement;

  constructor(db: Database, options: FrameTurnRequestManagerOptions = {}) {
    this.#db = db;
    this.#maxQueued = options.maxQueuedPerSession ?? 8;
    this.#leaseMs = options.leaseMs ?? 120_000;
    this.#now = options.now ?? Date.now;
    this.#get = db.prepare("SELECT * FROM frame_turn_requests WHERE request_id = ?");
  }

  #stamp(): string {
    return new Date(this.#now()).toISOString();
  }

  #row(requestId: string): RequestRow {
    const row = this.#get.get(requestId) as RequestRow | null | undefined;
    if (!row)
      throw new FrameTurnLedgerError(`Frame request ${requestId} lost its claim.`, "CLAIM_LOST");
    return row;
  }

  #expireAbandoned(sessionId: string): void {
    const cutoff = new Date(this.#now() - this.#leaseMs).toISOString();
    const stamp = this.#stamp();
    this.#db
      .prepare(
        `
      UPDATE frame_turn_requests
      SET status = 'recovery_required', owner_token = NULL,
          error_code = 'HOST_INTERRUPTED',
          error_message = 'The host stopped while this turn was active. Review state before retrying.',
          effects_may_have_committed = 1, updated_at = ?, completed_at = ?
      WHERE session_id = ? AND status = 'active'
        AND (heartbeat_at IS NULL OR heartbeat_at < ?)
    `
      )
      .run(stamp, stamp, sessionId, cutoff);
    this.#db
      .prepare(
        `
      UPDATE frame_turn_tool_calls SET status = 'uncertain', updated_at = ?
      WHERE status = 'started' AND request_id IN (
        SELECT request_id FROM frame_turn_requests
        WHERE session_id = ? AND status = 'recovery_required' AND error_code = 'HOST_INTERRUPTED'
      )
    `
      )
      .run(stamp, sessionId);
    // Rotate ownership instead of deleting an expired lock. The row is a
    // durable recovery hold and its new token fences a paused worker that
    // resumes after expiry. Explicit recovery (#713) must clear the hold.
    this.#db
      .prepare(
        `
      UPDATE frame_session_locks
      SET status = 'recovery_required', owner_token = 'recovery:' || operation_id,
          error_code = 'HOST_INTERRUPTED',
          error_message = 'The host stopped during a frame mutation. Review state before continuing.',
          effects_may_have_committed = 1
      WHERE session_id = ? AND status = 'active' AND heartbeat_at < ?
    `
      )
      .run(sessionId, cutoff);
    const recovery = this.#db
      .prepare(
        "SELECT 1 AS held FROM frame_session_locks WHERE session_id = ? AND status = 'recovery_required'"
      )
      .get(sessionId);
    this.#db
      .prepare(
        `
      UPDATE frame_turn_requests
      SET status = 'cancelled', owner_token = NULL,
          error_code = ?, error_message = ?,
          effects_may_have_committed = 0, updated_at = ?, completed_at = ?
      WHERE session_id = ? AND status = 'queued'
        AND (? = 1 OR heartbeat_at IS NULL OR heartbeat_at < ?)
    `
      )
      .run(
        recovery ? "SESSION_RECOVERY_REQUIRED" : "QUEUE_HOST_LOST",
        recovery
          ? "A prior frame mutation requires recovery before queued work can continue."
          : "The host stopped before this queued turn began.",
        stamp,
        stamp,
        sessionId,
        recovery ? 1 : 0,
        cutoff
      );
  }

  #recoveryHold(sessionId: string): boolean {
    return Boolean(
      this.#db
        .prepare(
          "SELECT 1 AS held FROM frame_session_locks WHERE session_id = ? AND status = 'recovery_required'"
        )
        .get(sessionId)
    );
  }

  #expireSession(sessionId: string): void {
    this.#db.transaction(() => this.#expireAbandoned(sessionId))();
  }

  async register(input: {
    requestId: string;
    sessionId: string;
    inputHash: string;
    expectedTurn: number;
    ownerToken: string;
  }): Promise<FrameTurnRegisterResult> {
    this.#expireSession(input.sessionId);
    const run = this.#db.transaction((): FrameTurnRegisterResult => {
      const existing = this.#get.get(input.requestId) as RequestRow | null | undefined;
      if (existing) {
        if (
          existing.session_id !== input.sessionId ||
          existing.input_hash !== input.inputHash ||
          existing.expected_turn !== input.expectedTurn
        ) {
          throw new FrameTurnLedgerError(
            "That request id was already used for a different frame turn.",
            "REQUEST_ID_CONFLICT"
          );
        }
        return { kind: "duplicate", request: requestOf(existing) };
      }
      if (this.#recoveryHold(input.sessionId)) {
        throw new FrameTurnLedgerError(
          "This session requires recovery review before another frame action.",
          "SESSION_RECOVERY_REQUIRED"
        );
      }

      const queued = this.#db
        .prepare(
          `
        SELECT COUNT(*) AS count FROM frame_turn_requests
        WHERE session_id = ? AND status = 'queued'
      `
        )
        .get(input.sessionId) as { count: number };
      if (queued.count >= this.#maxQueued) {
        throw new FrameTurnLedgerError("The frame turn queue is full.", "QUEUE_FULL");
      }

      const stamp = this.#stamp();
      this.#db
        .prepare(
          `
        INSERT INTO frame_turn_requests
          (request_id, session_id, input_hash, expected_turn, status, owner_token,
           heartbeat_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?)
      `
        )
        .run(
          input.requestId,
          input.sessionId,
          input.inputHash,
          input.expectedTurn,
          input.ownerToken,
          stamp,
          stamp,
          stamp
        );
      return { kind: "created", request: requestOf(this.#row(input.requestId)) };
    });
    return run();
  }

  async get(requestId: string): Promise<FrameTurnRequestRecord | null> {
    const row = this.#get.get(requestId) as RequestRow | null | undefined;
    return row ? requestOf(row) : null;
  }

  /**
   * Read client recovery state under the same transaction that expires
   * abandoned work and calculates its current queue position.
   */
  async inspect(requestId: string, sessionId: string): Promise<FrameTurnRequestInspection | null> {
    const run = this.#db.transaction((): FrameTurnRequestInspection | null => {
      this.#expireAbandoned(sessionId);
      const row = this.#get.get(requestId) as RequestRow | null | undefined;
      // Treat a request from another session as absent. Callers must not be
      // able to use an operation id to inspect a different save.
      if (!row || row.session_id !== sessionId) return null;
      const request = requestOf(row);
      if (request.status !== "queued") return { request };

      const earlier = this.#db
        .prepare(
          `
        SELECT COUNT(*) AS count FROM frame_turn_requests
        WHERE session_id = ? AND status = 'queued'
          AND rowid < (SELECT rowid FROM frame_turn_requests WHERE request_id = ?)
      `
        )
        .get(sessionId, requestId) as { count: number };
      const active = this.#db
        .prepare("SELECT COUNT(*) AS count FROM frame_session_locks WHERE session_id = ?")
        .get(sessionId) as { count: number };
      return { request, queuePosition: active.count + earlier.count + 1 };
    });
    return run();
  }

  /** Expire stale ownership and return any durable session recovery hold. */
  async inspectSessionRecovery(sessionId: string): Promise<FrameSessionRecoveryHold | null> {
    const run = this.#db.transaction((): FrameSessionRecoveryHold | null => {
      this.#expireAbandoned(sessionId);
      const row = this.#db
        .prepare(
          `SELECT session_id, operation_id, operation_type, error_code, error_message,
                  effects_may_have_committed, created_at, heartbeat_at
           FROM frame_session_locks
           WHERE session_id = ? AND status = 'recovery_required'`
        )
        .get(sessionId) as
        | {
            session_id: string;
            operation_id: string;
            operation_type: "turn" | "push";
            error_code: string | null;
            error_message: string | null;
            effects_may_have_committed: number;
            created_at: string;
            heartbeat_at: string;
          }
        | null
        | undefined;
      if (!row) return null;
      return {
        sessionId: row.session_id,
        operationId: row.operation_id,
        operationType: row.operation_type,
        errorCode: row.error_code ?? undefined,
        errorMessage: row.error_message ?? undefined,
        effectsMayHaveCommitted: row.effects_may_have_committed === 1,
        createdAt: row.created_at,
        updatedAt: row.heartbeat_at,
      };
    });
    return run();
  }

  /**
   * Clear a recovery hold only while the exact session revision the player
   * reviewed is still current. The revision check, turn terminalization, and
   * hold deletion share one write transaction, so another connection cannot
   * change state between review validation and release.
   *
   * `frameId: null` is the opening turn's review: no frame was ever
   * committed, so there is nothing to name. It is accepted only while the
   * session still has no committed frame (no last frame, no frame history,
   * frame turn 0) and `turn` is 0; otherwise the result is `frame_changed`.
   */
  async resolveSessionRecovery(input: {
    sessionId: string;
    recoveryId: string;
    reviewToken: string;
    frameId: string | null;
    turn: number;
  }): Promise<FrameSessionRecoveryResolution> {
    const run = this.#db.transaction((): FrameSessionRecoveryResolution => {
      this.#expireAbandoned(input.sessionId);
      const hold = this.#db
        .prepare(
          `SELECT operation_type FROM frame_session_locks
           WHERE session_id = ? AND operation_id = ? AND status = 'recovery_required'`
        )
        .get(input.sessionId, input.recoveryId) as
        | { operation_type: "turn" | "push" }
        | null
        | undefined;
      if (!hold) return "recovery_changed";

      const session = this.#db
        .prepare("SELECT state, revision FROM sessions WHERE id = ?")
        .get(input.sessionId) as { state: string; revision: number } | null | undefined;
      if (!session) return "session_not_found";
      const tokenMatch = /^session-revision:(\d+)$/.exec(input.reviewToken);
      if (!tokenMatch || Number(session.revision) !== Number(tokenMatch[1])) {
        return "session_changed";
      }

      const state = JSON.parse(session.state) as {
        worldState?: { frameTurn?: unknown; lastFrame?: unknown; frameHistory?: unknown };
      };
      const lastFrame = state.worldState?.lastFrame;
      const matchesOpeningState =
        lastFrame == null && (state.worldState?.frameTurn ?? 0) === 0 && input.turn === 0;
      if (input.frameId === null) {
        const history = state.worldState?.frameHistory;
        const noCommittedFrames =
          matchesOpeningState && (!Array.isArray(history) || history.length === 0);
        if (!noCommittedFrames) return "frame_changed";
      } else {
        const persisted =
          lastFrame && typeof lastFrame === "object"
            ? (lastFrame as { id?: unknown; turn?: unknown })
            : null;
        const matchesPersistedFrame =
          persisted?.id === input.frameId && persisted.turn === input.turn;
        if (!matchesOpeningState && !matchesPersistedFrame) return "frame_changed";
      }

      if (hold.operation_type === "turn") {
        const recoverable = this.#db
          .prepare(
            `SELECT 1 AS recoverable FROM frame_turn_requests
             WHERE request_id = ? AND session_id = ? AND status = 'recovery_required'`
          )
          .get(input.recoveryId, input.sessionId);
        if (!recoverable) return "recovery_changed";
        const stamp = this.#stamp();
        const settled = this.#db
          .prepare(
            `UPDATE frame_turn_requests
             SET status = 'cancelled', owner_token = NULL,
                 error_code = 'RECOVERY_REVIEWED',
                 error_message = 'The uncertain turn was reconciled against reviewed session state.',
                 effects_may_have_committed = 1, updated_at = ?, completed_at = ?
             WHERE request_id = ? AND session_id = ? AND status = 'recovery_required'`
          )
          .run(stamp, stamp, input.recoveryId, input.sessionId);
        if (Number(settled.changes) !== 1) {
          throw new Error("Recovery request changed inside its write transaction.");
        }
      }

      const released = this.#db
        .prepare(
          `DELETE FROM frame_session_locks
           WHERE session_id = ? AND operation_id = ? AND status = 'recovery_required'`
        )
        .run(input.sessionId, input.recoveryId);
      if (Number(released.changes) !== 1) {
        throw new Error("Recovery hold changed inside its write transaction.");
      }
      return "resolved";
    });
    return run();
  }

  async tryClaim(requestId: string, ownerToken: string): Promise<FrameTurnClaimResult> {
    const before = this.#row(requestId);
    this.#expireSession(before.session_id);
    const run = this.#db.transaction((): FrameTurnClaimResult => {
      const refreshed = this.#row(requestId);
      if (this.#recoveryHold(refreshed.session_id)) {
        throw new FrameTurnLedgerError(
          "This session requires recovery review before another frame action.",
          "SESSION_RECOVERY_REQUIRED"
        );
      }
      if (refreshed.status === "active" && refreshed.owner_token === ownerToken) {
        return { kind: "acquired", request: requestOf(refreshed) };
      }
      if (refreshed.status !== "queued") {
        throw new FrameTurnLedgerError(
          `Frame request ${requestId} is ${refreshed.status}.`,
          "CLAIM_LOST"
        );
      }
      if (refreshed.owner_token !== ownerToken) {
        throw new FrameTurnLedgerError(
          `Frame request ${requestId} belongs to another host.`,
          "CLAIM_LOST"
        );
      }
      const heartbeat = this.#stamp();
      this.#db
        .prepare(
          "UPDATE frame_turn_requests SET heartbeat_at = ?, updated_at = ? WHERE request_id = ?"
        )
        .run(heartbeat, heartbeat, requestId);
      const earlier = this.#db
        .prepare(
          `
        SELECT COUNT(*) AS count FROM frame_turn_requests
        WHERE session_id = ? AND status = 'queued'
          AND rowid < (SELECT rowid FROM frame_turn_requests WHERE request_id = ?)
      `
        )
        .get(refreshed.session_id, requestId) as {
        count: number;
      };
      const active = this.#db
        .prepare(
          `
        SELECT COUNT(*) AS count FROM frame_session_locks WHERE session_id = ? AND status = 'active'
      `
        )
        .get(refreshed.session_id) as { count: number };
      if (active.count > 0 || earlier.count > 0) {
        return {
          kind: "queued",
          request: requestOf(refreshed),
          position: active.count + earlier.count + 1,
        };
      }

      const stamp = this.#stamp();
      this.#db
        .prepare(
          `INSERT INTO frame_session_locks
           (session_id, operation_id, owner_token, heartbeat_at, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(refreshed.session_id, requestId, ownerToken, stamp, stamp);
      const changed = this.#db
        .prepare(
          `
        UPDATE frame_turn_requests
        SET status = 'active', owner_token = ?, heartbeat_at = ?, updated_at = ?
        WHERE request_id = ? AND status = 'queued'
      `
        )
        .run(ownerToken, stamp, stamp, requestId);
      if (Number(changed.changes) !== 1) {
        throw new FrameTurnLedgerError(`Frame request ${requestId} lost admission.`, "CLAIM_LOST");
      }
      return { kind: "acquired", request: requestOf(this.#row(requestId)) };
    });
    return run();
  }

  /**
   * Extend the lease of a claimed (`active`) request and its session lock.
   *
   * Applies to an active request only: a queued request holds no
   * `frame_session_locks` row until {@link tryClaim} acquires it, so there
   * is no lease to extend. Returns `false` — and changes nothing — when the
   * request is not active, is owned by another token, or its lock is gone.
   */
  async heartbeat(requestId: string, ownerToken: string): Promise<boolean> {
    const run = this.#db.transaction(() => {
      const stamp = this.#stamp();
      const result = this.#db
        .prepare(
          `
        UPDATE frame_turn_requests SET heartbeat_at = ?, updated_at = ?
        WHERE request_id = ? AND status = 'active' AND owner_token = ?
      `
        )
        .run(stamp, stamp, requestId, ownerToken);
      const lock = this.#db
        .prepare(
          `UPDATE frame_session_locks SET heartbeat_at = ?
           WHERE operation_id = ? AND owner_token = ? AND status = 'active'`
        )
        .run(stamp, requestId, ownerToken);
      // Throwing rolls the transaction back, so a miss on either row leaves
      // both untouched (#1410).
      if (Number(result.changes) !== 1 || Number(lock.changes) !== 1) {
        throw new HeartbeatMissed();
      }
      return true;
    });
    try {
      return run();
    } catch (error) {
      if (error instanceof HeartbeatMissed) return false;
      throw error;
    }
  }

  /** Yield a claim that has not begun execution (for a local push race). */
  async releaseToQueue(requestId: string, ownerToken: string): Promise<boolean> {
    const run = this.#db.transaction(() => {
      const stamp = this.#stamp();
      const result = this.#db
        .prepare(
          `
        UPDATE frame_turn_requests
        SET status = 'queued', heartbeat_at = ?, updated_at = ?
        WHERE request_id = ? AND status = 'active' AND owner_token = ?
      `
        )
        .run(stamp, stamp, requestId, ownerToken);
      if (Number(result.changes) !== 1) return false;
      const released = this.#db
        .prepare(
          "DELETE FROM frame_session_locks WHERE operation_id = ? AND owner_token = ? AND status = 'active'"
        )
        .run(requestId, ownerToken);
      return Number(released.changes) === 1;
    });
    return run();
  }

  async complete(requestId: string, ownerToken: string, frame: unknown): Promise<void> {
    const run = this.#db.transaction(() => {
      const stamp = this.#stamp();
      const result = this.#db
        .prepare(
          `
        UPDATE frame_turn_requests
        SET status = 'completed', owner_token = NULL, frame_json = ?, updated_at = ?, completed_at = ?
        WHERE request_id = ? AND status = 'active' AND owner_token = ?
          AND EXISTS (
            SELECT 1 FROM frame_session_locks l
            WHERE l.session_id = frame_turn_requests.session_id
              AND l.operation_id = frame_turn_requests.request_id
              AND l.owner_token = ? AND l.status = 'active'
          )
      `
        )
        .run(JSON.stringify(frame), stamp, stamp, requestId, ownerToken, ownerToken);
      if (Number(result.changes) !== 1)
        throw new FrameTurnLedgerError(
          "Frame request claim was lost before completion.",
          "CLAIM_LOST"
        );
      const released = this.#db
        .prepare("DELETE FROM frame_session_locks WHERE operation_id = ? AND owner_token = ?")
        .run(requestId, ownerToken);
      if (Number(released.changes) !== 1)
        throw new FrameTurnLedgerError(
          "Frame request lease was lost before completion.",
          "CLAIM_LOST"
        );
    });
    run();
  }

  async settle(
    requestId: string,
    ownerToken: string,
    status: "failed" | "cancelled" | "recovery_required",
    error: { code: string; message: string; effectsMayHaveCommitted: boolean }
  ): Promise<boolean> {
    const stamp = this.#stamp();
    const params = [
      status,
      error.code,
      error.message,
      error.effectsMayHaveCommitted ? 1 : 0,
      stamp,
      stamp,
      requestId,
      ownerToken,
    ];
    const run = this.#db.transaction(() => {
      const current = this.#row(requestId);
      const result = this.#db
        .prepare(
          `
        UPDATE frame_turn_requests
        SET status = ?, owner_token = NULL, error_code = ?, error_message = ?,
            effects_may_have_committed = ?, updated_at = ?, completed_at = ?
        WHERE request_id = ? AND status IN ('queued', 'active') AND owner_token = ?
      `
        )
        .run(...params);
      if (Number(result.changes) !== 1) return false;
      if (status === "recovery_required") {
        this.#setRecoveryHold(
          current.session_id,
          requestId,
          ownerToken,
          error.code,
          error.message,
          error.effectsMayHaveCommitted
        );
      } else {
        this.#db
          .prepare(
            "DELETE FROM frame_session_locks WHERE operation_id = ? AND owner_token = ? AND status = 'active'"
          )
          .run(requestId, ownerToken);
      }
      return true;
    });
    return run();
  }

  #setRecoveryHold(
    sessionId: string,
    operationId: string,
    ownerToken: string,
    code: string,
    message: string,
    effectsMayHaveCommitted: boolean,
    operationType: "turn" | "push" = "turn"
  ): void {
    const stamp = this.#stamp();
    const changed = this.#db
      .prepare(
        `
      UPDATE frame_session_locks
      SET status = 'recovery_required', owner_token = 'recovery:' || operation_id,
          error_code = ?, error_message = ?, effects_may_have_committed = ?, heartbeat_at = ?
      WHERE session_id = ? AND operation_id = ? AND owner_token = ? AND status = 'active'
    `
      )
      .run(
        code,
        message,
        effectsMayHaveCommitted ? 1 : 0,
        stamp,
        sessionId,
        operationId,
        ownerToken
      );
    if (Number(changed.changes) === 0) {
      this.#db
        .prepare(
          `
        INSERT INTO frame_session_locks
          (session_id, operation_id, owner_token, operation_type, status,
           heartbeat_at, created_at, error_code, error_message, effects_may_have_committed)
        SELECT ?, ?, 'recovery:' || ?, ?, 'recovery_required', ?, ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM frame_session_locks WHERE session_id = ?)
      `
        )
        .run(
          sessionId,
          operationId,
          operationId,
          operationType,
          stamp,
          stamp,
          code,
          message,
          effectsMayHaveCommitted ? 1 : 0,
          sessionId
        );
    }
    this.#db
      .prepare(
        `
      UPDATE frame_turn_requests
      SET status = 'cancelled', owner_token = NULL,
          error_code = 'SESSION_RECOVERY_REQUIRED',
          error_message = 'A prior frame mutation requires recovery before queued work can continue.',
          effects_may_have_committed = 0, updated_at = ?, completed_at = ?
      WHERE session_id = ? AND status = 'queued'
    `
      )
      .run(stamp, stamp, sessionId);
  }

  /** Acquire the same durable session lock for a non-turn frame mutation. */
  async tryAcquireSessionLock(input: {
    sessionId: string;
    operationId: string;
    ownerToken: string;
    operationType?: "turn" | "push";
  }): Promise<boolean> {
    this.#expireSession(input.sessionId);
    const run = this.#db.transaction(() => {
      const held = this.#db
        .prepare("SELECT status FROM frame_session_locks WHERE session_id = ?")
        .get(input.sessionId) as { status: string } | null | undefined;
      if (held?.status === "recovery_required") {
        throw new FrameTurnLedgerError(
          "This session requires recovery review before another frame action.",
          "SESSION_RECOVERY_REQUIRED"
        );
      }
      if (held) return false;
      const stamp = this.#stamp();
      this.#db
        .prepare(
          `INSERT INTO frame_session_locks
             (session_id, operation_id, owner_token, operation_type, heartbeat_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.sessionId,
          input.operationId,
          input.ownerToken,
          input.operationType ?? "turn",
          stamp,
          stamp
        );
      return true;
    });
    return run();
  }

  async releaseSessionLock(operationId: string, ownerToken: string): Promise<boolean> {
    const result = this.#db
      .prepare(
        "DELETE FROM frame_session_locks WHERE operation_id = ? AND owner_token = ? AND status = 'active'"
      )
      .run(operationId, ownerToken);
    return Number(result.changes) === 1;
  }

  async heartbeatSessionLock(operationId: string, ownerToken: string): Promise<boolean> {
    const stamp = this.#stamp();
    const result = this.#db
      .prepare(
        `UPDATE frame_session_locks SET heartbeat_at = ?
         WHERE operation_id = ? AND owner_token = ? AND status = 'active'`
      )
      .run(stamp, operationId, ownerToken);
    return Number(result.changes) === 1;
  }

  /** Quarantine an operation whose mutation may have partially committed. */
  async requireSessionRecovery(input: {
    sessionId: string;
    operationId: string;
    ownerToken: string;
    code: string;
    message: string;
    effectsMayHaveCommitted?: boolean;
  }): Promise<boolean> {
    const run = this.#db.transaction(() => {
      const owned = this.#db
        .prepare(
          `SELECT 1 AS held FROM frame_session_locks
           WHERE session_id = ? AND operation_id = ? AND owner_token = ? AND status = 'active'`
        )
        .get(input.sessionId, input.operationId, input.ownerToken);
      if (!owned) return false;
      this.#setRecoveryHold(
        input.sessionId,
        input.operationId,
        input.ownerToken,
        input.code,
        input.message,
        input.effectsMayHaveCommitted ?? true,
        "push"
      );
      return true;
    });
    return run();
  }

  /**
   * How many tool calls this request has recorded, in any status. A row is
   * written before its tool starts, so zero means no tool ever began.
   */
  async countToolCalls(requestId: string): Promise<number> {
    const row = this.#db
      .prepare("SELECT COUNT(*) AS count FROM frame_turn_tool_calls WHERE request_id = ?")
      .get(requestId) as { count: number };
    return Number(row.count);
  }

  /** Start once, reuse completed results, and stop on any uncertain call. */
  async runTool<T>(input: {
    requestId: string;
    ownerToken: string;
    toolCallId: string;
    toolName: string;
    inputHash: string;
    run: () => Promise<T>;
  }): Promise<T> {
    const claim = this.#db.transaction((): { reused: boolean; value?: unknown } => {
      const request = this.#row(input.requestId);
      if (request.status !== "active" || request.owner_token !== input.ownerToken) {
        throw new FrameTurnLedgerError("The frame turn no longer owns its session.", "CLAIM_LOST");
      }
      const row = this.#db
        .prepare(
          `
        SELECT tool_name, input_hash, status, result_json FROM frame_turn_tool_calls
        WHERE request_id = ? AND tool_call_id = ?
      `
        )
        .get(input.requestId, input.toolCallId) as ToolRow | null | undefined;
      if (row) {
        if (row.tool_name !== input.toolName || row.input_hash !== input.inputHash) {
          throw new FrameTurnLedgerError(
            "A tool-call id was reused with different input.",
            "REQUEST_ID_CONFLICT"
          );
        }
        if (row.status === "completed") {
          const envelope = parseJson(row.result_json) as { value?: unknown } | undefined;
          return { reused: true, value: envelope?.value };
        }
        throw new FrameTurnLedgerError(
          "A previous tool mutation has an uncertain outcome.",
          "CLAIM_LOST"
        );
      }
      const stamp = this.#stamp();
      this.#db
        .prepare(
          `
        INSERT INTO frame_turn_tool_calls
          (request_id, tool_call_id, tool_name, input_hash, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'started', ?, ?)
      `
        )
        .run(input.requestId, input.toolCallId, input.toolName, input.inputHash, stamp, stamp);
      return { reused: false };
    })();
    if (claim.reused) return claim.value as T;

    try {
      const value = await input.run();
      const stamp = this.#stamp();
      const result = this.#db
        .prepare(
          `
        UPDATE frame_turn_tool_calls
        SET status = 'completed', result_json = ?, updated_at = ?
        WHERE request_id = ? AND tool_call_id = ? AND status = 'started'
          AND EXISTS (
            SELECT 1 FROM frame_turn_requests r
            JOIN frame_session_locks l ON l.session_id = r.session_id
            WHERE r.request_id = ? AND r.status = 'active' AND r.owner_token = ?
              AND l.operation_id = r.request_id AND l.owner_token = ? AND l.status = 'active'
          )
      `
        )
        .run(
          JSON.stringify({ value }),
          stamp,
          input.requestId,
          input.toolCallId,
          input.requestId,
          input.ownerToken,
          input.ownerToken
        );
      if (Number(result.changes) !== 1) {
        throw new FrameTurnLedgerError(
          "The frame turn lost its lease while a tool was running.",
          "CLAIM_LOST"
        );
      }
      return value;
    } catch (error) {
      const stamp = this.#stamp();
      this.#db
        .prepare(
          `
        UPDATE frame_turn_tool_calls SET status = 'uncertain', updated_at = ?
        WHERE request_id = ? AND tool_call_id = ? AND status = 'started'
      `
        )
        .run(stamp, input.requestId, input.toolCallId);
      await this.settle(input.requestId, input.ownerToken, "recovery_required", {
        code: "TOOL_OUTCOME_UNCERTAIN",
        message: `The ${input.toolName} operation may have committed before it stopped.`,
        effectsMayHaveCommitted: true,
      });
      throw error;
    }
  }
}
