import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createDatabase, type Database } from "@mythxengine/storage";
import type { ImageGenerationProvenance } from "@mythxengine/types";

export type ImageGenErrorCode =
  | "INVALID_PARAMS"
  | "GPU_ERROR"
  | "TIMEOUT"
  | "CANCELLED"
  | "STORAGE_ERROR";

export interface ImageGenJobResult {
  requestId: string;
  imageUrl: string;
  mediaId: string;
  width: number;
  height: number;
  seed: number | null;
  requestedSeed: number | null;
  generationTimeMs: number;
  provenance: ImageGenerationProvenance;
}

export interface ImageGenJobError {
  requestId: string;
  error: string;
  code: ImageGenErrorCode;
}

export type ImageGenJobStatus = "running" | "committing" | "complete" | "error" | "cancelled";

export interface ImageGenJobRecord {
  requestId: string;
  sessionId: string;
  status: ImageGenJobStatus;
  startedAt: number;
  updatedAt: number;
  deadlineAt: number;
  result: ImageGenJobResult | null;
  error: ImageGenJobError | null;
}

interface JobRow {
  request_id: string;
  session_id: string;
  status: ImageGenJobStatus;
  started_at: number;
  updated_at: number;
  deadline_at: number;
  result_json: string | null;
  error_json: string | null;
}

function recordFromRow(row: JobRow): ImageGenJobRecord {
  return {
    requestId: row.request_id,
    sessionId: row.session_id,
    status: row.status,
    startedAt: row.started_at,
    updatedAt: row.updated_at,
    deadlineAt: row.deadline_at,
    result: row.result_json ? (JSON.parse(row.result_json) as ImageGenJobResult) : null,
    error: row.error_json ? (JSON.parse(row.error_json) as ImageGenJobError) : null,
  };
}

/** Durable terminal status for standalone image jobs. */
export class ImageGenJobStore {
  readonly #db: Database;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.#db = createDatabase(path);
    this.#db.exec("PRAGMA journal_mode = WAL");
    this.#db.exec("PRAGMA busy_timeout = 5000");
    this.#db.exec(`
      CREATE TABLE IF NOT EXISTS imagegen_jobs (
        request_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('running', 'committing', 'complete', 'error', 'cancelled')),
        started_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deadline_at INTEGER NOT NULL,
        result_json TEXT,
        error_json TEXT,
        PRIMARY KEY (session_id, request_id)
      );
      CREATE INDEX IF NOT EXISTS imagegen_jobs_session_updated
        ON imagegen_jobs(session_id, updated_at);
    `);
  }

  recoverInterrupted(now: number): number {
    const error: ImageGenJobError = {
      requestId: "",
      error: "Image generation was interrupted; retry the request",
      code: "TIMEOUT",
    };
    const rows = this.#db
      .prepare(
        `SELECT request_id, session_id FROM imagegen_jobs
         WHERE status IN ('running', 'committing')`
      )
      .all() as Array<{ request_id: string; session_id: string }>;

    const update = this.#db.prepare(
      `UPDATE imagegen_jobs
       SET status = 'error', updated_at = ?, error_json = ?
       WHERE request_id = ? AND session_id = ? AND status IN ('running', 'committing')`
    );
    for (const row of rows) {
      update.run(
        now,
        JSON.stringify({ ...error, requestId: row.request_id }),
        row.request_id,
        row.session_id
      );
    }
    return rows.length;
  }

  pruneTerminal(before: number): number {
    const result = this.#db
      .prepare(
        `DELETE FROM imagegen_jobs
         WHERE status IN ('complete', 'error', 'cancelled') AND updated_at < ?`
      )
      .run(before);
    return Number(result.changes);
  }

  start(requestId: string, sessionId: string, startedAt: number, deadlineAt: number): boolean {
    const result = this.#db
      .prepare(
        `INSERT OR IGNORE INTO imagegen_jobs
          (request_id, session_id, status, started_at, updated_at, deadline_at)
         VALUES (?, ?, 'running', ?, ?, ?)`
      )
      .run(requestId, sessionId, startedAt, startedAt, deadlineAt);
    return Number(result.changes) === 1;
  }

  get(requestId: string, sessionId: string): ImageGenJobRecord | null {
    const row = this.#db
      .prepare(
        `SELECT request_id, session_id, status, started_at, updated_at, deadline_at,
                result_json, error_json
         FROM imagegen_jobs WHERE request_id = ? AND session_id = ?`
      )
      .get(requestId, sessionId) as JobRow | undefined;
    return row ? recordFromRow(row) : null;
  }

  beginCommit(requestId: string, sessionId: string, now: number): boolean {
    const result = this.#db
      .prepare(
        `UPDATE imagegen_jobs SET status = 'committing', updated_at = ?
         WHERE request_id = ? AND session_id = ? AND status = 'running'`
      )
      .run(now, requestId, sessionId);
    return Number(result.changes) === 1;
  }

  complete(resultValue: ImageGenJobResult, sessionId: string, now: number): boolean {
    const result = this.#db
      .prepare(
        `UPDATE imagegen_jobs
         SET status = 'complete', updated_at = ?, result_json = ?, error_json = NULL
         WHERE request_id = ? AND session_id = ? AND status = 'committing'`
      )
      .run(now, JSON.stringify(resultValue), resultValue.requestId, sessionId);
    return Number(result.changes) === 1;
  }

  fail(
    errorValue: ImageGenJobError,
    sessionId: string,
    now: number,
    allowed: readonly ImageGenJobStatus[] = ["running", "committing"]
  ): boolean {
    const placeholders = allowed.map(() => "?").join(", ");
    const result = this.#db
      .prepare(
        `UPDATE imagegen_jobs
         SET status = 'error', updated_at = ?, error_json = ?
         WHERE request_id = ? AND session_id = ? AND status IN (${placeholders})`
      )
      .run(now, JSON.stringify(errorValue), errorValue.requestId, sessionId, ...allowed);
    return Number(result.changes) === 1;
  }

  cancel(requestId: string, sessionId: string, now: number): ImageGenJobRecord | null {
    const error: ImageGenJobError = {
      requestId,
      error: "Image generation cancelled",
      code: "CANCELLED",
    };
    this.#db
      .prepare(
        `UPDATE imagegen_jobs
         SET status = 'cancelled', updated_at = ?, error_json = ?
         WHERE request_id = ? AND session_id = ? AND status = 'running'`
      )
      .run(now, JSON.stringify(error), requestId, sessionId);
    return this.get(requestId, sessionId);
  }

  close(): void {
    this.#db.close();
  }
}
