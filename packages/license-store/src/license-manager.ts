/**
 * SQLite-backed license manager.
 *
 * Audit + resend trail for the lifetime-license rollout. The actual
 * signed token is NEVER stored — it's deterministically re-derived
 * from this row when a customer needs a resend (canonical CBOR +
 * Ed25519 = same input, same output).
 *
 * See docs/license-system-spec.md §3.4 for the schema rationale and
 * §3.5 for the resend flow.
 */

import type { Database, Statement } from "@mythxengine/storage";
import { ensureLicenseSchema } from "./schema.js";

export interface LicenseRecord {
  /** Stable license UUID. */
  id: string;
  /** Stripe customer ID — for support resends + audit trail. */
  stripeCustomerId: string;
  /** Stripe Checkout session ID — UNIQUE; idempotency key for the webhook. */
  checkoutSessionId: string;
  /** Customer email captured at checkout. Null if Stripe didn't return it. */
  email: string | null;
  /** Tier slug. v1 has only "lifetime" but the column is open-ended. */
  tier: "lifetime";
  /** ISO timestamp the customer paid (used as the canonical iat). */
  issuedAt: string;
  /** ISO timestamp — versions built on or before this get free updates. */
  updatesUntil: string;
  /** Last 8 chars of the original token. Debug aid for support tickets. */
  tokenLast8: string;
  /** ISO timestamp if revoked. Null in normal operation. */
  revokedAt: string | null;
  /** Auto-set on insert; reflects DB write time, not the iat. */
  createdAt: string;
}

export interface CreateLicenseInput {
  id: string;
  stripeCustomerId: string;
  checkoutSessionId: string;
  email: string | null;
  tier: "lifetime";
  issuedAt: string;
  updatesUntil: string;
  tokenLast8: string;
}

export class LicenseManager {
  private stmts: {
    insert: Statement;
    findById: Statement;
    findByCheckoutSession: Statement;
    findByEmail: Statement;
    revoke: Statement;
  };

  constructor(db: Database) {
    // The prepares below fail on a connection that never saw the
    // license DDL, so apply it first (idempotent, memoized).
    ensureLicenseSchema(db);
    this.stmts = {
      insert: db.prepare(`
        INSERT INTO licenses
          (id, stripe_customer_id, checkout_session_id, email,
           tier, issued_at, updates_until, token_last8)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `),
      findById: db.prepare(`SELECT * FROM licenses WHERE id = ?`),
      findByCheckoutSession: db.prepare(`SELECT * FROM licenses WHERE checkout_session_id = ?`),
      // Order by issued_at (when the customer actually paid) since
      // created_at can tie for two near-simultaneous inserts. id as
      // a deterministic tiebreaker.
      findByEmail: db.prepare(
        `SELECT * FROM licenses WHERE email = ? ORDER BY issued_at DESC, id DESC`
      ),
      revoke: db.prepare(`UPDATE licenses SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`),
    };
  }

  /**
   * Insert a new license row. The webhook calls this exactly once per
   * `checkout.session.completed`; the UNIQUE constraint on
   * `checkout_session_id` provides idempotency at the DB layer in case
   * Stripe re-delivers a webhook before the in-memory dedup catches it.
   *
   * Returns true if the row was inserted, false if a row for this
   * checkout session already existed (webhook re-delivery).
   */
  create(input: CreateLicenseInput): boolean {
    try {
      this.stmts.insert.run(
        input.id,
        input.stripeCustomerId,
        input.checkoutSessionId,
        input.email,
        input.tier,
        input.issuedAt,
        input.updatesUntil,
        input.tokenLast8
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Only swallow the conflict that represents Stripe re-delivery
      // (same checkout_session_id). Any other UNIQUE violation —
      // notably a duplicate primary-key `id` from a UUID collision —
      // is a real bug and must surface so callers don't silently
      // discard work.
      if (/UNIQUE constraint failed:\s*licenses\.checkout_session_id/i.test(msg)) {
        return false;
      }
      throw err;
    }
  }

  findById(id: string): LicenseRecord | null {
    return this.toRecord(this.stmts.findById.get(id));
  }

  /**
   * Look up by Stripe checkout session id. Used by the webhook to
   * detect re-delivery before generating a new license id.
   */
  findByCheckoutSession(checkoutSessionId: string): LicenseRecord | null {
    return this.toRecord(this.stmts.findByCheckoutSession.get(checkoutSessionId));
  }

  /**
   * Look up all licenses for an email. Used by the resend endpoint
   * (one customer can theoretically own multiple licenses across
   * orgs / gift purchases / etc.).
   */
  findByEmail(email: string): LicenseRecord[] {
    const rows = this.stmts.findByEmail.all(email) as RawRow[];
    return rows.map((r) => this.toRecord(r)!);
  }

  /**
   * Mark a license revoked. Idempotent — calling on an already-revoked
   * license is a no-op (the WHERE clause filters out non-null
   * revoked_at). Returns true iff a row was actually updated.
   *
   * Note: revocation is currently audit-only — without an online
   * recheck the desktop app won't notice. If/when we add a revocation
   * list to the in-app updater, this column becomes load-bearing.
   */
  revoke(id: string, at: string = new Date().toISOString()): boolean {
    const result = this.stmts.revoke.run(at, id);
    return result.changes > 0;
  }

  private toRecord(row: unknown): LicenseRecord | null {
    if (!row || typeof row !== "object") return null;
    const r = row as RawRow;
    return {
      id: r.id,
      stripeCustomerId: r.stripe_customer_id,
      checkoutSessionId: r.checkout_session_id,
      email: r.email,
      tier: r.tier as "lifetime",
      issuedAt: r.issued_at,
      updatesUntil: r.updates_until,
      tokenLast8: r.token_last8,
      revokedAt: r.revoked_at,
      createdAt: r.created_at,
    };
  }
}

interface RawRow {
  id: string;
  stripe_customer_id: string;
  checkout_session_id: string;
  email: string | null;
  tier: string;
  issued_at: string;
  updates_until: string;
  token_last8: string;
  revoked_at: string | null;
  created_at: string;
}
