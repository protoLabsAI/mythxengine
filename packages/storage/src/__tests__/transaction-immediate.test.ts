/**
 * Database.transaction() is IMMEDIATE (#818)
 *
 * A read-then-write inside a transaction must be atomic against other
 * connections: a concurrent writer waits for the lock rather than landing
 * between the read and the write. Two connections to one WAL file stand
 * in for two processes. This runs the Node driver; transaction-bun-smoke.ts
 * runs the same scenario on bun:sqlite (`pnpm --filter @mythxengine/storage
 * test:bun`).
 */

import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { raceInsideTransaction } from "./transaction-race.js";

describe("Database.transaction", () => {
  it("holds the write lock from BEGIN, so another connection's write waits", () => {
    const dir = mkdtempSync(join(tmpdir(), "transaction-immediate-"));
    try {
      const outcome = raceInsideTransaction(join(dir, "race.db"));
      expect(outcome.transaction).toBe("committed");
      expect(outcome.otherWriter).toMatch(/locked|busy/i);
      expect(outcome.finalValue).toBe("from-transaction");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
