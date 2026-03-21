/**
 * Run session manager contract tests against SqliteSessionManager.
 */
import { describe, afterEach } from "vitest";
import Database from "better-sqlite3";
import {
  sessionManagerContractTests,
  type SessionManagerFactory,
} from "./contracts/session-manager.contract.js";
import { SqliteSessionManager } from "../managers/sqlite-session-manager.js";
import { initializeSchema } from "../sqlite/schema.js";

describe("SqliteSessionManager", () => {
  let db: Database.Database;

  const factory: SessionManagerFactory = {
    async create() {
      db = new Database(":memory:");
      initializeSchema(db);
      return new SqliteSessionManager(db);
    },
    async cleanup() {
      db.close();
    },
  };

  afterEach(async () => {
    await factory.cleanup();
  });

  sessionManagerContractTests(factory);
});
