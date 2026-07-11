/**
 * Quota helpers + ensureLicenseSchema — the license-store slice of
 * the schema is self-applying: any storage connection that ran the
 * base `initializeSchema` can be handed to these helpers without
 * extra wiring.
 *
 * The end-to-end gate behavior (requireLicenseOrQuota) is covered in
 * apps/web/src/lib/license/__tests__/quota-gate.test.ts; this suite
 * covers the storage-facing surface that lives in this package.
 */

import { describe, beforeEach, afterEach, it, expect } from "vitest";
import {
  createDatabase,
  initializeSchema,
  createWorldStub,
  type Database,
} from "@mythxengine/storage";
import { ensureLicenseSchema } from "../schema.js";
import {
  countQuotaConsumed,
  setPackQuotaGate,
  setPackStartInputHash,
  getPackStartInputHash,
} from "../quota.js";

let db: Database;

beforeEach(() => {
  db = createDatabase(":memory:");
  initializeSchema(db);
});

afterEach(() => {
  db.close();
});

describe("ensureLicenseSchema", () => {
  it("creates the licenses table and quota columns on a base-schema DB", () => {
    ensureLicenseSchema(db);

    // licenses table exists and is queryable.
    expect(db.prepare("SELECT COUNT(*) AS c FROM licenses").get()).toEqual({ c: 0 });
    // quota columns exist on world_packs.
    expect(() =>
      db.prepare("SELECT quota_gate, start_input_hash FROM world_packs").all()
    ).not.toThrow();
  });

  it("is idempotent — repeat calls and pre-migrated DBs are no-ops", () => {
    ensureLicenseSchema(db);
    expect(() => ensureLicenseSchema(db)).not.toThrow();

    // A second connection object over an already-migrated schema must
    // also pass (the applied-probe answers per-database, not per
    // connection object).
    const again = createDatabase(":memory:");
    initializeSchema(again);
    ensureLicenseSchema(again);
    expect(() => ensureLicenseSchema(again)).not.toThrow();
    again.close();
  });

  it("self-heals when its first application rolls back with the caller's transaction", () => {
    // SQLite DDL is transactional. At /api/generate/start a licensed
    // request's FIRST license-store touch on a fresh DB happens inside
    // the stub-insert transaction (setPackStartInputHash) — if that
    // transaction rolls back, the license DDL rolls back with it. A
    // per-connection memo would keep claiming the schema exists and
    // fail every later call with "no such column" until process
    // restart; the probe-based ensure must notice and re-apply.
    const doomed = db.transaction(() => {
      createWorldStub(db, "p-doomed", "p-doomed", { status: "generating" });
      setPackStartInputHash(db, "p-doomed", "hash-1"); // first ensure — DDL inside this txn
      throw new Error("boom");
    });
    expect(() => doomed()).toThrow("boom");

    // The rollback took the DDL with it; the helpers must recover.
    createWorldStub(db, "p-live", "p-live", { status: "generating" });
    setPackQuotaGate(db, "p-live", "generate_new_world");
    setPackStartInputHash(db, "p-live", "hash-2");
    expect(countQuotaConsumed(db, "generate_new_world")).toBe(1);
    expect(getPackStartInputHash(db, "p-live")).toBe("hash-2");
  });

  it("throws when the base storage schema was never initialized", () => {
    const bare = createDatabase(":memory:");
    // world_packs doesn't exist — the quota ALTER must surface the
    // wiring bug instead of being swallowed.
    expect(() => ensureLicenseSchema(bare)).toThrow(/no such table/i);
    bare.close();
  });
});

describe("quota helpers", () => {
  it("counts only packs stamped with the matching gate", () => {
    createWorldStub(db, "p-paid", "p-paid", { status: "generating" }); // no quota_gate
    createWorldStub(db, "p-demo", "p-demo", { status: "generating" });
    setPackQuotaGate(db, "p-demo", "generate_new_world");

    expect(countQuotaConsumed(db, "generate_new_world")).toBe(1);
    expect(countQuotaConsumed(db, "create_blank_world")).toBe(0);
  });

  it("refunds the slot when the stamped pack is deleted", () => {
    createWorldStub(db, "p1", "p1", { status: "generating" });
    setPackQuotaGate(db, "p1", "generate_new_world");
    expect(countQuotaConsumed(db, "generate_new_world")).toBe(1);

    db.prepare("DELETE FROM world_packs WHERE id = ?").run("p1");
    expect(countQuotaConsumed(db, "generate_new_world")).toBe(0);
  });

  it("setPackQuotaGate throws on unknown packId (receipt must not silently drop)", () => {
    expect(() => setPackQuotaGate(db, "missing", "generate_new_world")).toThrow(
      /pack 'missing' not found/
    );
  });

  it("start-input hash round-trips and is null for unknown packs", () => {
    createWorldStub(db, "p1", "p1", { status: "generating" });
    expect(getPackStartInputHash(db, "p1")).toBeNull();

    setPackStartInputHash(db, "p1", "deadbeef");
    expect(getPackStartInputHash(db, "p1")).toBe("deadbeef");

    expect(getPackStartInputHash(db, "missing")).toBeNull();
  });
});
