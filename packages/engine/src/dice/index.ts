/**
 * Dice exports
 */

export { parseDice, isValidDiceExpression } from "./parser.js";
export { rollDice, rollDie, rollNd, lookupAbilityModifier, abilityTermModifier } from "./roller.js";
export {
  calculateNetAdvantage,
  rollD20WithAdvantage,
  rollWithAdvantage,
  type BetterRoll,
} from "./advantage.js";
