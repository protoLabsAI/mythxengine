/**
 * @mythxengine/license-store
 *
 * Server-side license persistence for the paid rollout. Lives outside
 * `@mythxengine/storage` on purpose: storage is part of the public
 * mythx-mcp export and must carry zero license mechanics (see
 * docs/public-repo-extraction-plan.md §1.3). This package layers the
 * `licenses` audit table and the free-tier quota columns on top of
 * the shared SQLite connection that storage hands out.
 */

export { LicenseManager } from "./license-manager.js";
export type { LicenseRecord, CreateLicenseInput } from "./license-manager.js";

// License quota — derived view of free-tier usage for unlicensed
// installs. Each consumed slot is represented by a `world_packs` row
// whose `quota_gate` column matches; deleting the pack refunds the
// slot. See docs/license-system-spec.md §6.
export {
  countQuotaConsumed,
  setPackQuotaGate,
  setPackStartInputHash,
  getPackStartInputHash,
} from "./quota.js";

export { ensureLicenseSchema } from "./schema.js";
