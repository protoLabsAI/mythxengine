/**
 * Run world pack manager contract tests against SqliteWorldPackManager.
 */
import { describe, afterEach } from "vitest";
import Database from "better-sqlite3";
import {
  worldPackManagerContractTests,
  type WorldPackManagerFactory,
} from "./contracts/worldpack-manager.contract.js";
import { SqliteWorldPackManager } from "../managers/sqlite-worldpack-manager.js";
import { initializeSchema } from "../sqlite/schema.js";

describe("SqliteWorldPackManager", () => {
  let db: Database.Database;

  const factory: WorldPackManagerFactory = {
    async create() {
      db = new Database(":memory:");
      initializeSchema(db);
      return new SqliteWorldPackManager(db);
    },
    async cleanup() {
      db.close();
    },
  };

  afterEach(async () => {
    await factory.cleanup();
  });

  worldPackManagerContractTests(factory);
});
