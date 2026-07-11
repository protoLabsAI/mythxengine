/**
 * License-store schema — the license-specific slice of the shared
 * SQLite database.
 *
 * `@mythxengine/storage` owns the base schema (sessions, world_packs,
 * ...) and knows nothing about licensing. This module layers the
 * paid-rollout DDL on top of an already-initialized connection:
 *
 * - the `licenses` audit table (see docs/license-system-spec.md §3.4)
 * - the `world_packs.quota_gate` / `world_packs.start_input_hash`
 *   columns backing the free-tier quota model (spec §6)
 *
 * Every entry point in this package (LicenseManager, the quota
 * helpers) calls `ensureLicenseSchema` before touching the DB, so
 * consumers never have to wire schema init themselves — any Database
 * handle from `getDb()` / `createDatabase()` + `initializeSchema()`
 * just works.
 */

import type { Database } from "@mythxengine/storage";

const LICENSE_SCHEMA_SQL = `
-- Licenses: lifetime-license issuance audit trail.
-- The actual signed token isn't stored here — it's deterministically
-- re-derived from this row when a customer needs a resend (canonical
-- CBOR + Ed25519 = same input, same output). token_last8 is for the
-- "the customer says their token ends with X" support case only.
-- email uses COLLATE NOCASE so the resend lookup works regardless of
-- the casing the customer types into a support form.
-- See docs/license-system-spec.md §3.4 for the schema rationale.
CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  stripe_customer_id TEXT NOT NULL,
  checkout_session_id TEXT NOT NULL UNIQUE,
  email TEXT COLLATE NOCASE,
  tier TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  updates_until TEXT NOT NULL,
  token_last8 TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_licenses_email ON licenses(email COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_licenses_customer ON licenses(stripe_customer_id);
`;

/**
 * Idempotent additions to storage-owned tables. SQLite has no
 * `ADD COLUMN IF NOT EXISTS`, so each ALTER is caught-and-swallowed
 * when the column already exists (same pattern as storage's own
 * migration list).
 */
const MIGRATIONS: ReadonlyArray<{ description: string; sql: string }> = [
  {
    // The "free-tier receipt": when a world pack was created via the
    // unlicensed quota path (FREE_QUOTAS in apps/web/src/lib/license/server),
    // this column records the gate id (e.g. 'generate_new_world').
    // The gate-check counts un-deleted packs with this column set to
    // decide whether the install still has a free slot — so deleting
    // the pack naturally refunds the slot, no counter to reconcile.
    // NULL on every paid-path pack and every pack created before this
    // column landed.
    description: "world_packs.quota_gate (PR #387 — quota-via-pack-row)",
    sql: "ALTER TABLE world_packs ADD COLUMN quota_gate TEXT",
  },
  {
    // Backs `countQuotaConsumed` (called on every gate request that
    // could quota-pass). Most installs have ≤5 packs so the table
    // scan is cheap, but the index keeps the cost flat as users
    // accumulate worlds.
    description: "idx_world_packs_quota_gate (PR #387 — quota count perf)",
    sql: "CREATE INDEX IF NOT EXISTS idx_world_packs_quota_gate ON world_packs(quota_gate)",
  },
  {
    // Hash of {campaignSeed, tier, settings} captured at /api/generate/start.
    // /api/generate/run validates incoming inputs against this hash for
    // packs created without a paid license, so a demo install can't
    // turn one quota-backed stub into unlimited regenerations by varying
    // the seed. NULL on packs created before this column landed and on
    // packs created via non-/start paths (e.g. POST /api/worlds, import).
    description: "world_packs.start_input_hash (PR #387 — demo regen lockdown)",
    sql: "ALTER TABLE world_packs ADD COLUMN start_input_hash TEXT",
  },
];

/**
 * Is the license slice already applied, as seen by this connection?
 *
 * The probe targets the artifact of the LAST entry in `MIGRATIONS`
 * (everything before it is individually idempotent, so a partially
 * applied schema — e.g. a crash between execs — probes false and
 * re-runs the whole list). If you append a migration, point this at
 * the new final artifact.
 *
 * Deliberately NOT a per-connection memo (e.g. a `WeakSet<Database>`):
 * SQLite DDL is transactional, so if the first-ever ensure on a
 * connection runs inside a caller's `db.transaction(...)` that later
 * rolls back — reachable at /api/generate/start, where a licensed
 * request's first license-store touch is `setPackStartInputHash`
 * inside the stub-insert transaction — the DDL is rolled back with it.
 * A memo would keep claiming the schema exists and poison every later
 * call on that connection until process restart. The pragma probe
 * reflects what the connection can actually see, so a rollback simply
 * re-applies on the next call.
 */
function isLicenseSchemaApplied(db: Database): boolean {
  const row = db
    .prepare("SELECT 1 FROM pragma_table_info('world_packs') WHERE name = 'start_input_hash'")
    .get();
  return row != null;
}

/**
 * Apply the license slice of the schema to `db`. Idempotent and cheap
 * (a single pragma probe when already applied), so callers may invoke
 * it freely.
 *
 * The base storage schema must already be initialized — the quota
 * columns ALTER `world_packs`, so a connection that never ran
 * storage's `initializeSchema` fails here with "no such table",
 * which is a real wiring bug and should surface.
 */
export function ensureLicenseSchema(db: Database): void {
  if (isLicenseSchemaApplied(db)) return;

  db.exec(LICENSE_SCHEMA_SQL);
  for (const m of MIGRATIONS) {
    try {
      db.exec(m.sql);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // SQLite throws "duplicate column name" on ADD COLUMN when the
      // column already exists (including DBs created back when storage
      // owned these migrations, or when two processes race the apply).
      // Anything else is a real failure and should propagate so
      // deploys catch it.
      if (!/duplicate column|already exists/i.test(msg)) {
        throw err;
      }
    }
  }
}
