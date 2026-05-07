/**
 * Vitest-only shim: maps bun:sqlite → better-sqlite3 so SQLite tests
 * can run under Node/vitest without changing production code.
 */
import BetterSQLite3 from "better-sqlite3";

export type Database = BetterSQLite3.Database;
export type Statement = BetterSQLite3.Statement;
export const Database = BetterSQLite3;
