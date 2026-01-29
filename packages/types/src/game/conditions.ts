/**
 * Conditions and effects
 */

import type { AbilityName } from "./abilities.js";
import type { GameTime } from "./state.js";

/**
 * A status condition on a character
 */
export interface Condition {
  id: string;
  name: string;
  description: string;
  duration: number | "permanent" | "until_rest";
  effects: Effect[];
  stackable: boolean;
  /** Optional: game time when this condition expires (for time-based conditions) */
  expiresAtGameTime?: GameTime;
}

/**
 * An effect that modifies game state
 */
export type Effect =
  | { type: "MODIFY_ABILITY"; ability: AbilityName; amount: number }
  | { type: "MODIFY_SKILL"; skillId: string; amount: number }
  | { type: "MODIFY_HP"; amount: number }
  | { type: "MODIFY_DEFENSE"; amount: number }
  | { type: "ADD_CONDITION"; conditionId: string }
  | { type: "REMOVE_CONDITION"; conditionId: string }
  | { type: "SET_FLAG"; flag: string; value: boolean }
  | {
      type: "DEAL_DAMAGE";
      targetId: string;
      amount: number | string;
      damageType: string;
    }
  | { type: "HEAL"; targetId: string; amount: number | string }
  | { type: "NARRATIVE"; text: string };

export type EffectType = Effect["type"];

/**
 * Common conditions
 */
export const COMMON_CONDITIONS = {
  WOUNDED: {
    id: "wounded",
    name: "Wounded",
    description: "-1 to all tests",
    duration: "until_rest" as const,
    effects: [
      { type: "MODIFY_ABILITY" as const, ability: "STR" as const, amount: -1 },
      { type: "MODIFY_ABILITY" as const, ability: "AGI" as const, amount: -1 },
      { type: "MODIFY_ABILITY" as const, ability: "WIT" as const, amount: -1 },
      { type: "MODIFY_ABILITY" as const, ability: "CON" as const, amount: -1 },
    ],
    stackable: false,
  },
  STUNNED: {
    id: "stunned",
    name: "Stunned",
    description: "Skip next turn",
    duration: 1,
    effects: [],
    stackable: false,
  },
  FRIGHTENED: {
    id: "frightened",
    name: "Frightened",
    description: "-2 to attacks, can't approach source",
    duration: 3,
    effects: [{ type: "MODIFY_SKILL" as const, skillId: "combat", amount: -2 }],
    stackable: false,
  },
  INSPIRED: {
    id: "inspired",
    name: "Inspired",
    description: "+2 to all tests until end of scene",
    duration: "until_rest" as const,
    effects: [
      { type: "MODIFY_ABILITY" as const, ability: "STR" as const, amount: 2 },
      { type: "MODIFY_ABILITY" as const, ability: "AGI" as const, amount: 2 },
      { type: "MODIFY_ABILITY" as const, ability: "WIT" as const, amount: 2 },
      { type: "MODIFY_ABILITY" as const, ability: "CON" as const, amount: 2 },
    ],
    stackable: false,
  },
} as const;
