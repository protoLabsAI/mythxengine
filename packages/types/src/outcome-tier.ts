/**
 * The five-tier outcome schema, in a zod-only leaf module so both
 * `frames.ts` and `snapshots.ts` can use it — `frames.ts` imports
 * `snapshots.ts`, so defining it in either would create an import cycle.
 */

import { z } from "zod";

/**
 * The five-tier outcome of a roll — shared by the resolution beat, the
 * pending decisions that preview where a roll can land, and the
 * TEST_RESOLVED game event.
 */
export const OutcomeTierSchema = z.enum([
  "critical_success",
  "success",
  "partial",
  "failure",
  "critical_failure",
]);
export type OutcomeTier = z.infer<typeof OutcomeTierSchema>;
