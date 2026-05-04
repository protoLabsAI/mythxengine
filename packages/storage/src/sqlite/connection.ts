/**
 * SQLite Connection Factory
 *
 * Singleton per resolved file path. Enables WAL mode for
 * safe multi-process access (MCP server + web app).
 */

import { Database } from "bun:sqlite";
import { mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { initializeSchema } from "./schema.js";

const connections = new Map<string, Database>();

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
  const db = new Database(resolved);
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
