/**
 * License-quota query helpers — derived view of the install's free-tier
 * usage.
 *
 * The "quota" isn't a counter we maintain. Each free-tier slot is
 * represented by a row in `world_packs` whose `quota_gate` column
 * matches the gate id (see the migration in ./schema.ts). To decide
 * whether the install still has a free slot:
 *
 *   countQuotaConsumed(db, gate) < FREE_QUOTAS[gate]
 *
 * Deleting the pack drops the row, the count goes back down, and the
 * user has their slot back — no counter reconciliation, no orphaned
 * state. This was the requested "delete-refunds-the-slot" behavior:
 * the demo gets one **alive** custom-generated world, not one ever.
 *
 * Spec: docs/license-system-spec.md §6.
 */

import type { Database } from "@mythxengine/storage";
import { ensureLicenseSchema } from "./schema.js";

/**
 * How many alive packs were created against this gate's free-tier
 * allowance? Used by `requireLicenseOrQuota` to decide whether to
 * issue a quota pass.
 */
export function countQuotaConsumed(db: Database, gateId: string): number {
  ensureLicenseSchema(db);
  const row = db
    .prepare("SELECT COUNT(*) AS c FROM world_packs WHERE quota_gate = ?")
    .get(gateId) as { c: number } | undefined;
  return row?.c ?? 0;
}

/**
 * Stamp a pack as quota-backed for a given gate. Called inside the
 * same transaction that inserts the pack stub at gate-passing routes
 * (e.g. /api/generate/start), so a successful insert + stamp is
 * atomic with the gate decision and a rolled-back insert refunds
 * the slot automatically.
 */
export function setPackQuotaGate(db: Database, packId: string, gateId: string): void {
  ensureLicenseSchema(db);
  // Throw on no-op UPDATE so a typo in packId can't silently drop the
  // receipt — a missing stamp would let the demo user generate again
  // without hitting the quota wall.
  const result = db
    .prepare("UPDATE world_packs SET quota_gate = ? WHERE id = ?")
    .run(gateId, packId);
  if (result.changes === 0) {
    throw new Error(`setPackQuotaGate: pack '${packId}' not found`);
  }
}

/**
 * Stamp a pack with its captured /start input hash. Used at
 * /api/generate/start so /api/generate/run can later validate that
 * an unlicensed retry uses the same campaignSeed/tier/settings —
 * blocks the "burn one quota slot, regenerate forever with new
 * seeds" loophole.
 */
export function setPackStartInputHash(db: Database, packId: string, hash: string): void {
  ensureLicenseSchema(db);
  db.prepare("UPDATE world_packs SET start_input_hash = ? WHERE id = ?").run(hash, packId);
}

/**
 * Read the captured input hash for a pack. Returns null if the pack
 * doesn't exist or wasn't created via /start.
 */
export function getPackStartInputHash(db: Database, packId: string): string | null {
  ensureLicenseSchema(db);
  const row = db.prepare("SELECT start_input_hash FROM world_packs WHERE id = ?").get(packId) as
    | { start_input_hash: string | null }
    | undefined;
  return row?.start_input_hash ?? null;
}
