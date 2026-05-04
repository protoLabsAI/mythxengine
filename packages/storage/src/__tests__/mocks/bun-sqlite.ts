/**
 * Vitest-only shim: maps bun:sqlite → better-sqlite3 so SQLite tests
 * can run under Node/vitest without changing production code.
 *
 * better-sqlite3 and bun:sqlite share the same core API surface:
 * new Database(), .exec(), .prepare(), .transaction(), stmt.run(),
 * stmt.get(), stmt.all(). The differences (return types, some flags)
 * don't affect the tests in this package.
 */
import BetterSQLite3 from "better-sqlite3";

export type Database = BetterSQLite3.Database;
export type Statement = BetterSQLite3.Statement;
export const Database = BetterSQLite3;
