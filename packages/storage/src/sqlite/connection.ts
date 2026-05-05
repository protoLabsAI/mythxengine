/**
 * SQLite Connection Factory
 *
 * Singleton per resolved file path. Enables WAL mode for
 * safe multi-process access (MCP server + web app).
 */

import type { Database } from "bun:sqlite";
import { createRequire } from "node:module";
import { mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { initializeSchema } from "./schema.js";

const connections = new Map<string, Database>();

// Lazy-load bun:sqlite via createRequire so this module can be imported
// in Node.js environments (e.g. during next build or vitest) without
// immediately failing. The actual Database constructor is resolved only
// when getDb() is first called.
//
// In vitest, a setup file patches Module._load to redirect 'bun:sqlite'
// to better-sqlite3 before any test runs.
let _DatabaseClass: (new (path: string) => Database) | undefined;
function getDbClass(): new (path: string) => Database {
  if (!_DatabaseClass) {
    const req = createRequire(import.meta.url);
    const mod = req("bun:sqlite") as { Database: new (path: string) => Database };
    _DatabaseClass = mod.Database;
  }
  return _DatabaseClass;
}

/**
 * Get or create a SQLite database connection.
 *
 * - Opens the database file (creates if missing)
 * - Enables WAL mode for concurrent read/write across processes
 * - Sets busy timeout to 5s for write contention
 * - Initializes schema on first open
 *
 * Returns the same instance for the same resolved path.
 */
export function getDb(dbPath: string): Database {
  const resolved = resolve(dbPath);
  const existing = connections.get(resolved);
  if (existing) return existing;

  mkdirSync(dirname(resolved), { recursive: true });
  const Db = getDbClass();
  const db = new Db(resolved);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA foreign_keys = ON");

  initializeSchema(db);

  connections.set(resolved, db);
  return db;
}

/**
 * Close all cached connections. Used in tests.
 */
export function closeAll(): void {
  for (const db of connections.values()) {
    db.close();
  }
  connections.clear();
}

export type { Database };
