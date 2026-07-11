/**
 * Tests for the quota-aware license gate (`requireLicenseOrQuota`)
 * and the pack-derived quota model.
 *
 * Exercises the helper against a real in-memory SQLite database via
 * the runtime-adaptive driver in @mythxengine/storage. No mocking of storage queries — we want
 * to catch counter-update bugs end-to-end.
 *
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createDatabase, type Database } from "@mythxengine/storage";
import type { NextRequest } from "next/server";
import type { LicensePayload } from "@mythxengine/license-kit";
import { generateKeypair, signLicense } from "@mythxengine/license-kit/sign";
import { initializeSchema, createWorldStub } from "@mythxengine/storage";
import {
  countQuotaConsumed,
  setPackQuotaGate,
  setPackStartInputHash,
  getPackStartInputHash,
} from "@mythxengine/license-store";
import {
  requireLicenseOrQuota,
  isQuotaPass,
  __resetServerGateCacheForTests,
  type LicenseGateOrQuotaResult,
  type LicenseGatePass,
  type LicenseGateQuotaPass,
} from "../server";

let db: Database;
let publicKey: string;
let privateKey: string;

beforeEach(async () => {
  ({ publicKey, privateKey } = await generateKeypair());
  vi.stubEnv("NEXT_PUBLIC_LICENSE_PUBLIC_KEY", publicKey);
  __resetServerGateCacheForTests();

  db = createDatabase(":memory:");
  initializeSchema(db);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  __resetServerGateCacheForTests();
  db.close();
});

const examplePayload = (overrides: Partial<LicensePayload> = {}): LicensePayload => ({
  id: "01900000-0000-7000-8000-000000000001",
  cust: "cus_quota_test",
  iat: "2026-05-04T12:00:00.000Z",
  tier: "lifetime",
  updates_until: "2027-05-04T12:00:00.000Z",
  ck: "cs_quota_test",
  ...overrides,
});

function makeReq(headers: Record<string, string> = {}): NextRequest {
  return new Request("http://localhost/api/whatever", {
    method: "POST",
    headers,
  }) as unknown as NextRequest;
}

function isLicensePass(r: LicenseGateOrQuotaResult): r is LicenseGatePass {
  return typeof r === "object" && r !== null && "payload" in r;
}

/**
 * Simulates what /api/generate/start does: insert a stub and stamp
 * it as quota-backed. Used by tests to drive the count helper.
 */
function consumePackSlot(db: Database, packId: string, gate: string) {
  createWorldStub(db, packId, "test", { status: "generating" });
  setPackQuotaGate(db, packId, gate);
}

describe("requireLicenseOrQuota", () => {
  it("returns full license pass when a valid header is present", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    const req = makeReq({ "x-mythx-license": token });

    const result = await requireLicenseOrQuota(req, "generate_new_world", { db });

    expect(isLicensePass(result)).toBe(true);
    if (!isLicensePass(result)) return;
    expect(result.payload.tier).toBe("lifetime");
    expect(result.gate).toBe("generate_new_world");
  });

  it("returns a quota pass for a fresh demo install on a quota-eligible gate", async () => {
    const result = await requireLicenseOrQuota(makeReq(), "generate_new_world", { db });

    expect(result).not.toBeInstanceOf(Response);
    expect(isLicensePass(result)).toBe(false);

    const pass = result as LicenseGateQuotaPass;
    expect(isQuotaPass(pass)).toBe(true);
    expect(pass.gate).toBe("generate_new_world");
    // Free=1, used=0 → remaining post-consume preview = 0.
    expect(pass.remaining).toBe(0);
  });

  it("returns 402 once a quota-backed pack exists", async () => {
    consumePackSlot(db, "pack-1", "generate_new_world");
    expect(countQuotaConsumed(db, "generate_new_world")).toBe(1);

    const result = await requireLicenseOrQuota(makeReq(), "generate_new_world", { db });

    expect(result).toBeInstanceOf(Response);
    if (!(result instanceof Response)) return;
    expect(result.status).toBe(402);
    const body = (await result.json()) as { reason: string; gate: string };
    expect(body.gate).toBe("generate_new_world");
    expect(body.reason).toBe("missing_license");
  });

  it("refunds the slot when the quota-backed pack is deleted", async () => {
    consumePackSlot(db, "pack-1", "generate_new_world");
    expect(countQuotaConsumed(db, "generate_new_world")).toBe(1);

    db.prepare("DELETE FROM world_packs WHERE id = ?").run("pack-1");
    expect(countQuotaConsumed(db, "generate_new_world")).toBe(0);

    // Demo can claim a fresh slot now that the prior pack is gone.
    const result = await requireLicenseOrQuota(makeReq(), "generate_new_world", { db });
    expect(result).not.toBeInstanceOf(Response);
    expect(isQuotaPass(result as LicenseGateQuotaPass)).toBe(true);
  });

  it("does not give a quota pass for non-quota-eligible gates", async () => {
    // create_blank_world has FREE_QUOTAS = 0 — demo always 402s.
    const result = await requireLicenseOrQuota(makeReq(), "create_blank_world", { db });

    expect(result).toBeInstanceOf(Response);
    if (!(result instanceof Response)) return;
    expect(result.status).toBe(402);
  });

  it("does not fall through to quota when the license is malformed", async () => {
    // A spoofed/expired token reports `bad_signature` (or similar) —
    // those reasons must NOT unlock the free slot, otherwise demos
    // could pretend-spoof their way into infinite uses.
    const req = makeReq({ "x-mythx-license": "v1.bogus.bogus" });

    const result = await requireLicenseOrQuota(req, "generate_new_world", { db });

    expect(result).toBeInstanceOf(Response);
    if (!(result instanceof Response)) return;
    expect(result.status).toBe(402);
    const body = (await result.json()) as { reason: string };
    // Should be a verify failure, NOT missing_license — proves we
    // didn't reach the quota fallback.
    expect(body.reason).not.toBe("missing_license");
    // Demo's free slot is intact — the bad-token attempt didn't
    // create a quota-backed pack.
    expect(countQuotaConsumed(db, "generate_new_world")).toBe(0);
  });

  it("isQuotaPass distinguishes the two pass shapes", () => {
    const license: LicenseGatePass = {
      payload: examplePayload(),
      gate: "generate_new_world",
    };
    const quota: LicenseGateQuotaPass = {
      viaQuota: true,
      gate: "generate_new_world",
      remaining: 0,
    };
    expect(isQuotaPass(license)).toBe(false);
    expect(isQuotaPass(quota)).toBe(true);
  });
});

describe("storage quota helpers", () => {
  it("counts only packs with quota_gate set to the matching gate", () => {
    createWorldStub(db, "p-paid", "p-paid", { status: "generating" }); // no quota_gate
    consumePackSlot(db, "p-demo", "generate_new_world");
    consumePackSlot(db, "p-blank", "create_blank_world");

    expect(countQuotaConsumed(db, "generate_new_world")).toBe(1);
    expect(countQuotaConsumed(db, "create_blank_world")).toBe(1);
    // Paid pack (no quota_gate) doesn't show up under any gate.
    expect(countQuotaConsumed(db, "duplicate_world")).toBe(0);
  });

  it("setPackStartInputHash + getPackStartInputHash round-trip", () => {
    createWorldStub(db, "p1", "p1", { status: "generating" });
    expect(getPackStartInputHash(db, "p1")).toBeNull();

    setPackStartInputHash(db, "p1", "deadbeef");
    expect(getPackStartInputHash(db, "p1")).toBe("deadbeef");
  });

  it("getPackStartInputHash returns null for unknown packId", () => {
    expect(getPackStartInputHash(db, "missing")).toBeNull();
  });
});
