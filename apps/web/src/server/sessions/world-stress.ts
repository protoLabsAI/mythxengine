/**
 * A new character's stress tracker from its world's rules (#784): max,
 * starting stress and minimum come from the pack's stressConfig, so a
 * world where stress is a penalty starts characters where its rules say.
 */

import {
  createStressTracker,
  resolveRules,
  type StressTracker,
  type WorldRulesConfig,
} from "@mythxengine/types";

export function newStressTracker(rules: WorldRulesConfig | undefined): StressTracker {
  return createStressTracker(resolveRules(rules).mechanics.stressConfig);
}
