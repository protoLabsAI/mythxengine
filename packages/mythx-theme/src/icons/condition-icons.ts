/**
 * Condition Icons - Status effect icons for game conditions
 *
 * Uses emoji fallbacks for now. Can be extended with sprite-based icons later.
 */

import { registerIcons, type IconDefinition } from "./icon-registry.js";

// Condition icon definitions with emoji fallbacks
const conditionIconDefinitions: Record<string, IconDefinition> = {
  // Negative conditions
  "condition-poisoned": {
    name: "poisoned",
    category: "condition",
    emoji: "💀",
  },
  "condition-stunned": {
    name: "stunned",
    category: "condition",
    emoji: "⚡",
  },
  "condition-paralyzed": {
    name: "paralyzed",
    category: "condition",
    emoji: "🔒",
  },
  "condition-frightened": {
    name: "frightened",
    category: "condition",
    emoji: "😱",
  },
  "condition-blinded": {
    name: "blinded",
    category: "condition",
    emoji: "👁️",
  },
  "condition-deafened": {
    name: "deafened",
    category: "condition",
    emoji: "👂",
  },
  "condition-prone": {
    name: "prone",
    category: "condition",
    emoji: "⬇️",
  },
  "condition-restrained": {
    name: "restrained",
    category: "condition",
    emoji: "⛓️",
  },
  "condition-grappled": {
    name: "grappled",
    category: "condition",
    emoji: "✊",
  },
  "condition-incapacitated": {
    name: "incapacitated",
    category: "condition",
    emoji: "💫",
  },
  "condition-unconscious": {
    name: "unconscious",
    category: "condition",
    emoji: "😵",
  },
  "condition-exhausted": {
    name: "exhausted",
    category: "condition",
    emoji: "😴",
  },
  "condition-burning": {
    name: "burning",
    category: "condition",
    emoji: "🔥",
  },
  "condition-frozen": {
    name: "frozen",
    category: "condition",
    emoji: "❄️",
  },
  "condition-bleeding": {
    name: "bleeding",
    category: "condition",
    emoji: "🩸",
  },
  "condition-charmed": {
    name: "charmed",
    category: "condition",
    emoji: "💕",
  },
  "condition-confused": {
    name: "confused",
    category: "condition",
    emoji: "😵‍💫",
  },
  "condition-cursed": {
    name: "cursed",
    category: "condition",
    emoji: "☠️",
  },
  "condition-petrified": {
    name: "petrified",
    category: "condition",
    emoji: "🗿",
  },
  "condition-silenced": {
    name: "silenced",
    category: "condition",
    emoji: "🤐",
  },
  "condition-slowed": {
    name: "slowed",
    category: "condition",
    emoji: "🐢",
  },
  "condition-weakened": {
    name: "weakened",
    category: "condition",
    emoji: "📉",
  },

  // Positive conditions
  "condition-blessed": {
    name: "blessed",
    category: "condition",
    emoji: "✨",
  },
  "condition-hasted": {
    name: "hasted",
    category: "condition",
    emoji: "💨",
  },
  "condition-invisible": {
    name: "invisible",
    category: "condition",
    emoji: "👻",
  },
  "condition-protected": {
    name: "protected",
    category: "condition",
    emoji: "🛡️",
  },
  "condition-empowered": {
    name: "empowered",
    category: "condition",
    emoji: "⚔️",
  },
  "condition-regenerating": {
    name: "regenerating",
    category: "condition",
    emoji: "💚",
  },
  "condition-inspired": {
    name: "inspired",
    category: "condition",
    emoji: "🌟",
  },
  "condition-flying": {
    name: "flying",
    category: "condition",
    emoji: "🦅",
  },
  "condition-shielded": {
    name: "shielded",
    category: "condition",
    emoji: "🛡️",
  },
  "condition-focused": {
    name: "focused",
    category: "condition",
    emoji: "🎯",
  },

  // Neutral conditions
  "condition-concentrating": {
    name: "concentrating",
    category: "condition",
    emoji: "🎯",
  },
  "condition-hidden": {
    name: "hidden",
    category: "condition",
    emoji: "🫥",
  },
  "condition-dodging": {
    name: "dodging",
    category: "condition",
    emoji: "🏃",
  },
  "condition-raging": {
    name: "raging",
    category: "condition",
    emoji: "😤",
  },
  "condition-transformed": {
    name: "transformed",
    category: "condition",
    emoji: "🔮",
  },

  // Generic/fallback
  "condition-unknown": {
    name: "unknown",
    category: "condition",
    emoji: "❓",
  },
};

// Register all condition icons
registerIcons(conditionIconDefinitions);

// Export for direct access if needed
export { conditionIconDefinitions };

/**
 * Get the icon ID for a condition name
 * Normalizes the condition name and returns the registry key
 */
export function getConditionIconId(conditionName: string): string {
  const normalized = conditionName.toLowerCase().replace(/\s+/g, "-");
  const id = `condition-${normalized}`;
  // Return the id if it exists, otherwise fallback to unknown
  return conditionIconDefinitions[id] ? id : "condition-unknown";
}
