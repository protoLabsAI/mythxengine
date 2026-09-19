// Direct Bun smoke for #818, not a claim that Vitest runs under Bun:
// bun:sqlite's transaction() is DEFERRED unless the adapter asks for
// IMMEDIATE. Run with `pnpm --filter @mythxengine/storage test:bun`.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { raceInsideTransaction } from "./transaction-race.js";

assert.ok(process.versions.bun, "run this with bun");
const dir = mkdtempSync(join(tmpdir(), "transaction-bun-smoke-"));
try {
  const outcome = raceInsideTransaction(join(dir, "race.db"));
  assert.equal(outcome.transaction, "committed");
  assert.match(outcome.otherWriter, /locked|busy/i);
  assert.equal(outcome.finalValue, "from-transaction");
  console.log(`bun ${process.versions.bun}: transaction() is IMMEDIATE`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
