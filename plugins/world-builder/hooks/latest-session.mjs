/**
 * latest-session.mjs — read the most recently updated session from the
 * MCP server's SQLite database, for the PreCompact and SessionEnd hooks.
 *
 * Sessions live in `<data dir>/mythx.db`, table `sessions` (see
 * packages/storage/src/sqlite/schema.ts): `state` holds the SessionState
 * as JSON and `updated_at` an ISO timestamp.
 *
 * Uses Node's builtin `node:sqlite`, which the server itself needs (Node
 * >= 22.13), so a plugin install has it with nothing else to install — no
 * `sqlite3` CLI, no npm package, no monorepo checkout. The database is
 * opened read-only; the server may be writing to it at the same time,
 * which WAL mode allows.
 *
 * Never throws: with no database, an older Node, a locked or unreadable
 * file, or no sessions, readLatestSession() resolves to null and the hook
 * stays quiet.
 *
 * Run the hook's node with --no-warnings: node:sqlite prints an
 * ExperimentalWarning to stderr on load.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * @param {string} dataDir the server's data directory (RPG_MCP_DATA_DIR)
 * @returns {Promise<object | null>} the parsed SessionState, or null
 */
export async function readLatestSession(dataDir) {
  const dbPath = join(dataDir, "mythx.db");
  if (!existsSync(dbPath)) return null;

  let db;
  try {
    const { DatabaseSync } = await import("node:sqlite");
    db = new DatabaseSync(dbPath, { readOnly: true });
    db.exec("PRAGMA busy_timeout = 2000");
    const row = db
      .prepare("SELECT state FROM sessions ORDER BY updated_at DESC, rowid DESC LIMIT 1")
      .get();
    return row ? JSON.parse(row.state) : null;
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // already closed
    }
  }
}
