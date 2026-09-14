import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createDatabase } from "../sqlite/connection.js";
import { ensureDir } from "./ensure-dir.js";

const queues = new Map<string, Promise<void>>();

/** Package-internal diagnostic used to pin queue cleanup in regression tests. */
export function activeMediaLockCount(): number {
  return queues.size;
}

/**
 * Serialize a complete media mutation, including file cleanup. Canonical paths
 * share a queue across manager instances. SQLite's OS lock extends that boundary
 * to other processes; it is released even if a writer crashes. This database is
 * a persistent lock identity, not media storage: never unlink it while serving.
 */
export async function withMediaLock<T>(directory: string, fn: () => Promise<T>): Promise<T> {
  await ensureDir(directory);
  const key = await realpath(directory);
  const previous = queues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  queues.set(key, tail);
  await previous;
  try {
    const db = createDatabase(join(key, ".manifest-lock.sqlite"));
    try {
      // A synchronous busy timeout would block the process that needs to finish
      // its asynchronous filesystem work. Retry asynchronously instead.
      db.exec("PRAGMA busy_timeout = 0");
      const deadline = performance.now() + 30_000;
      for (;;) {
        try {
          db.exec("BEGIN IMMEDIATE");
          break;
        } catch (error) {
          const busy =
            typeof error === "object" &&
            error !== null &&
            (("errcode" in error && error.errcode === 5) ||
              ("code" in error && error.code === "SQLITE_BUSY"));
          if (!busy) throw error;
          if (performance.now() >= deadline) {
            throw new Error(`Timed out waiting for media manifest lock: ${key}`, { cause: error });
          }
          await delay(10);
        }
      }
      // No SQL data is written. Closing rolls back this lock-only transaction
      // on both success and failure, after the filesystem callback has settled.
      return await fn();
    } finally {
      db.close();
    }
  } finally {
    release();
    if (queues.get(key) === tail) queues.delete(key);
  }
}
