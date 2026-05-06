/**
 * Tests for the quota-aware license gate (`requireLicenseOrQuota`).
 *
 * Exercises the helper against a real in-memory SQLite database via
 * the bun:sqlite → better-sqlite3 shim configured in
 * apps/web/vitest.config.ts. No mocking of storage queries — we want
 * to catch counter-update bugs end-to-end.
 *
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Database } from "bun:sqlite";
import type { NextRequest } from "next/server";
import type { LicensePayload } from "@mythxengine/license-kit";
import { generateKeypair, signLicense } from "@mythxengine/license-kit/sign";
import { initializeSchema, consumeQuota, getQuotaUsed } from "@mythxengine/storage";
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

  db = new Database(":memory:");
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

  it("returns 402 once the demo's free slot has been consumed", async () => {
    consumeQuota(db, "generate_new_world");
    expect(getQuotaUsed(db, "generate_new_world")).toBe(1);

    const result = await requireLicenseOrQuota(makeReq(), "generate_new_world", { db });

    expect(result).toBeInstanceOf(Response);
    if (!(result instanceof Response)) return;
    expect(result.status).toBe(402);
    const body = (await result.json()) as { reason: string; gate: string };
    expect(body.gate).toBe("generate_new_world");
    expect(body.reason).toBe("missing_license");
  });

  it("does not give a quota pass for non-quota-eligible gates", async () => {
    // image_generation has FREE_QUOTAS = 0 — demo always 402s.
    const result = await requireLicenseOrQuota(makeReq(), "image_generation", { db });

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
    // Demo's free slot is intact — the bad-token attempt didn't burn it.
    expect(getQuotaUsed(db, "generate_new_world")).toBe(0);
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

describe("storage consumeQuota", () => {
  it("creates the row on first consume and increments on subsequent", () => {
    expect(getQuotaUsed(db, "generate_new_world")).toBe(0);

    const r1 = consumeQuota(db, "generate_new_world");
    expect(r1.usedCount).toBe(1);
    expect(r1.lastConsumedAt).toBeTypeOf("number");

    const r2 = consumeQuota(db, "generate_new_world");
    expect(r2.usedCount).toBe(2);
    expect(r2.lastConsumedAt).not.toBeNull();
    expect(r2.lastConsumedAt!).toBeGreaterThanOrEqual(r1.lastConsumedAt!);
  });

  it("counters are independent across gate IDs", () => {
    consumeQuota(db, "generate_new_world");
    consumeQuota(db, "generate_new_world");
    consumeQuota(db, "image_generation");

    expect(getQuotaUsed(db, "generate_new_world")).toBe(2);
    expect(getQuotaUsed(db, "image_generation")).toBe(1);
  });
});
