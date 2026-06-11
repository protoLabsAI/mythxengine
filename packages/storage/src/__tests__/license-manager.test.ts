/**
 * LicenseManager — covers the full audit-trail surface: create with
 * idempotent re-delivery, lookup by id / checkout-session / email,
 * and revoke.
 *
 * Uses an in-memory SQLite per test for full isolation.
 */

import { describe, beforeEach, afterEach, it, expect } from "vitest";
import { createDatabase, type Database } from "../sqlite/connection.js";
import { initializeSchema } from "../sqlite/schema.js";
import { LicenseManager, type CreateLicenseInput } from "../managers/license-manager.js";

const exampleInput = (overrides: Partial<CreateLicenseInput> = {}): CreateLicenseInput => ({
  id: "01900000-0000-7000-8000-000000000001",
  stripeCustomerId: "cus_test_001",
  checkoutSessionId: "cs_test_001",
  email: "buyer@example.com",
  tier: "lifetime",
  issuedAt: "2026-05-03T12:00:00.000Z",
  updatesUntil: "2027-05-03T12:00:00.000Z",
  tokenLast8: "abcd1234",
  ...overrides,
});

describe("LicenseManager", () => {
  let db: Database;
  let mgr: LicenseManager;

  beforeEach(() => {
    db = createDatabase(":memory:");
    initializeSchema(db);
    mgr = new LicenseManager(db);
  });

  afterEach(() => {
    db.close();
  });

  describe("create", () => {
    it("inserts a new row and returns true", () => {
      const inserted = mgr.create(exampleInput());
      expect(inserted).toBe(true);

      const found = mgr.findById(exampleInput().id);
      expect(found).toMatchObject({
        id: exampleInput().id,
        stripeCustomerId: "cus_test_001",
        email: "buyer@example.com",
        tier: "lifetime",
        revokedAt: null,
      });
      // createdAt is auto-set; sanity-check it parses.
      expect(found?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it("returns false on UNIQUE conflict (Stripe webhook re-delivery)", () => {
      mgr.create(exampleInput());
      const second = mgr.create(exampleInput({ id: "01900000-0000-7000-8000-000000000002" }));
      // Same checkout_session_id — DB rejects, manager returns false.
      expect(second).toBe(false);
    });

    it("allows null email (Stripe didn't return one)", () => {
      const inserted = mgr.create(exampleInput({ email: null }));
      expect(inserted).toBe(true);
      expect(mgr.findById(exampleInput().id)?.email).toBeNull();
    });

    it("propagates non-checkout-session UNIQUE violations (e.g. duplicate id)", () => {
      mgr.create(exampleInput());
      // Same id, DIFFERENT checkout_session_id → primary-key conflict.
      // This is NOT Stripe re-delivery; it's a bug (UUID collision or
      // logic error). We must throw, not silently return false.
      expect(() =>
        mgr.create(
          exampleInput({
            id: exampleInput().id, // collide on PK
            checkoutSessionId: "cs_test_different",
          })
        )
      ).toThrow(/UNIQUE constraint failed/i);
    });
  });

  describe("findByCheckoutSession", () => {
    it("returns the row for a known checkout session", () => {
      mgr.create(exampleInput());
      const found = mgr.findByCheckoutSession("cs_test_001");
      expect(found?.id).toBe(exampleInput().id);
    });

    it("returns null for an unknown checkout session", () => {
      expect(mgr.findByCheckoutSession("cs_does_not_exist")).toBeNull();
    });
  });

  describe("findByEmail", () => {
    it("returns all licenses for an email, newest first", () => {
      mgr.create(
        exampleInput({
          id: "01900000-0000-7000-8000-aaaaaaaaaaaa",
          checkoutSessionId: "cs_a",
          issuedAt: "2026-01-01T00:00:00.000Z",
        })
      );
      // Deliberate gap so the created_at default ordering is testable.
      mgr.create(
        exampleInput({
          id: "01900000-0000-7000-8000-bbbbbbbbbbbb",
          checkoutSessionId: "cs_b",
          issuedAt: "2026-06-01T00:00:00.000Z",
        })
      );
      const all = mgr.findByEmail("buyer@example.com");
      expect(all).toHaveLength(2);
      // Ordered by issued_at DESC — the June row comes first.
      expect(all[0].id).toBe("01900000-0000-7000-8000-bbbbbbbbbbbb");
      expect(all[1].id).toBe("01900000-0000-7000-8000-aaaaaaaaaaaa");
    });

    it("returns an empty array for an unknown email", () => {
      expect(mgr.findByEmail("nobody@example.com")).toEqual([]);
    });

    it("matches case-insensitively (COLLATE NOCASE)", () => {
      // Customer pasted their email with funky casing into a support
      // form. The resend lookup must still find their license.
      mgr.create(exampleInput({ email: "Buyer@Example.COM" }));
      const found = mgr.findByEmail("buyer@example.com");
      expect(found).toHaveLength(1);
      expect(found[0].id).toBe(exampleInput().id);
    });

    it("does not match a different email's license", () => {
      mgr.create(exampleInput());
      mgr.create(
        exampleInput({
          id: "01900000-0000-7000-8000-cccccccccccc",
          checkoutSessionId: "cs_other",
          email: "someone-else@example.com",
        })
      );
      const buyer = mgr.findByEmail("buyer@example.com");
      expect(buyer).toHaveLength(1);
      expect(buyer[0].email).toBe("buyer@example.com");
    });
  });

  describe("revoke", () => {
    it("marks an active license revoked + returns true", () => {
      mgr.create(exampleInput());
      const at = "2026-12-01T12:00:00.000Z";
      const ok = mgr.revoke(exampleInput().id, at);
      expect(ok).toBe(true);
      expect(mgr.findById(exampleInput().id)?.revokedAt).toBe(at);
    });

    it("is idempotent — second call on a revoked license returns false", () => {
      mgr.create(exampleInput());
      mgr.revoke(exampleInput().id, "2026-12-01T12:00:00.000Z");
      const second = mgr.revoke(exampleInput().id, "2026-12-02T12:00:00.000Z");
      expect(second).toBe(false);
      // Original revoked_at preserved (the WHERE clause rejected the update).
      expect(mgr.findById(exampleInput().id)?.revokedAt).toBe("2026-12-01T12:00:00.000Z");
    });

    it("returns false for an unknown id", () => {
      expect(mgr.revoke("01900000-0000-7000-8000-ffffffffffff")).toBe(false);
    });

    it("uses 'now' as the default timestamp when omitted", () => {
      mgr.create(exampleInput());
      const ok = mgr.revoke(exampleInput().id);
      expect(ok).toBe(true);
      // Must be a parseable ISO timestamp; not asserting on exact value.
      const at = mgr.findById(exampleInput().id)?.revokedAt;
      expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });
});
