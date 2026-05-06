/**
 * License-quota query helpers.
 *
 * Tracks "free tier" usage on a per-gate basis for unlicensed installs.
 * The demo gets a small allowance (e.g. one custom-generated world)
 * before the upsell takes over. Counter is lifetime per install —
 * deleting the resulting world pack does NOT refund the slot, by
 * design (otherwise re-rolling the demo is trivial).
 *
 * Schema: see packages/storage/src/sqlite/schema.ts (`license_quota`).
 * Spec: docs/license-system-spec.md §6.
 */

import type { Database } from "bun:sqlite";

export interface QuotaRow {
  gateId: string;
  usedCount: number;
  lastConsumedAt: number | null;
}

interface QuotaDbRow {
  gate_id: string;
  used_count: number;
  last_consumed_at: number | null;
}

/**
 * Read current usage for a gate. Returns 0 if no row exists yet —
 * a fresh install has used nothing.
 */
export function getQuotaUsed(db: Database, gateId: string): number {
  const row = db.prepare("SELECT used_count FROM license_quota WHERE gate_id = ?").get(gateId) as
    | { used_count: number }
    | undefined;
  return row?.used_count ?? 0;
}

/**
 * Increment the counter for a gate. Atomic UPSERT — first call
 * creates the row at 1, subsequent calls bump by 1. Returns the
 * post-increment value so callers can log "you have N/M used."
 *
 * Caller decides timing: typically called only after a successful
 * outcome (world pack persisted, etc.), never speculatively at
 * gate-check time, so a failed run doesn't burn the slot.
 */
export function consumeQuota(db: Database, gateId: string): QuotaRow {
  const now = Date.now();
  db.prepare(
    `INSERT INTO license_quota (gate_id, used_count, last_consumed_at)
     VALUES (?, 1, ?)
     ON CONFLICT(gate_id) DO UPDATE SET
       used_count = used_count + 1,
       last_consumed_at = excluded.last_consumed_at`
  ).run(gateId, now);

  const row = db
    .prepare("SELECT gate_id, used_count, last_consumed_at FROM license_quota WHERE gate_id = ?")
    .get(gateId) as QuotaDbRow;
  return {
    gateId: row.gate_id,
    usedCount: row.used_count,
    lastConsumedAt: row.last_consumed_at,
  };
}

/**
 * List all quota rows. Used by `/api/license/quota` to render the
 * front-end's "you've used N of your free worlds" hint.
 */
export function listQuota(db: Database): QuotaRow[] {
  const rows = db
    .prepare("SELECT gate_id, used_count, last_consumed_at FROM license_quota")
    .all() as QuotaDbRow[];
  return rows.map((r) => ({
    gateId: r.gate_id,
    usedCount: r.used_count,
    lastConsumedAt: r.last_consumed_at,
  }));
}

/**
 * Test/admin helper: reset all quota rows. Not exposed via any HTTP
 * route — only the test suite and a future CLI need this. Re-rolling
 * the demo from the UI would defeat the "one per install" rule.
 */
export function resetAllQuota(db: Database): void {
  db.exec("DELETE FROM license_quota");
}
