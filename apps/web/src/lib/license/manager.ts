/**
 * Lazy LicenseManager — bound to the shared SQLite connection.
 *
 * Doesn't open the DB at module load (the route file might import
 * this for type-checking before runtime). The first call gets the
 * shared connection from `@mythxengine/storage` and constructs the
 * manager on top.
 */

import { LicenseManager } from "@mythxengine/license-store";
import { getDb } from "@mythxengine/storage";
import { DB_PATH } from "@/lib/data-paths";

let cached: LicenseManager | null = null;

export function getLicenseManager(): LicenseManager {
  if (cached) return cached;
  cached = new LicenseManager(getDb(DB_PATH));
  return cached;
}

/** Test helper — drops the cached instance so a fresh in-memory DB is used. */
export function __resetLicenseManagerForTests(): void {
  cached = null;
}
