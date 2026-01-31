/**
 * Tool Result Detection Utility
 *
 * Identifies raw tool results in message content.
 * Extracted from chat-interface.tsx for reusability.
 */

/**
 * Known tool result JSON keys organized by category
 */
export const TOOL_RESULT_KEYS = {
  // Dice roll results
  dice: ["expression", "rolls", "total", "critical", "modifier"],
  // Character operations
  character: ["character", "changes", "currentState", "characterId"],
  // Session operations
  session: ["session", "characters", "combat", "gameTime", "notes"],
  // World pack operations
  worldPack: ["worldPack", "archetypes", "locations", "npcs", "monsters"],
  // Generic tool responses (require multiple to match, or combine with category-specific)
  generic: ["success", "result", "error", "message", "data"],
} as const;

/**
 * Category-specific keys (high confidence - one match is enough)
 */
export const CATEGORY_SPECIFIC_KEYS = [
  ...TOOL_RESULT_KEYS.dice,
  ...TOOL_RESULT_KEYS.character,
  ...TOOL_RESULT_KEYS.session,
  ...TOOL_RESULT_KEYS.worldPack,
];

/**
 * Generic keys (low confidence - require multiple matches or combo with specific)
 */
export const GENERIC_KEYS = TOOL_RESULT_KEYS.generic;

/**
 * Minimum number of generic keys required when no category-specific key is present
 */
const MIN_GENERIC_KEYS_REQUIRED = 2;

/**
 * Check if content looks like a raw tool result (JSON object)
 *
 * Tool results are JSON objects containing known keys from MCP tool responses.
 * This helps filter out raw JSON from the chat display.
 *
 * Detection rules (to avoid false positives):
 * - If any category-specific key is present, it's a tool result
 * - If only generic keys are present, require at least 2 matches
 *
 * @param content - String content to check
 * @returns true if content appears to be a tool result
 */
export function isToolResult(content: string): boolean {
  const trimmed = content.trim();

  // Tool results are typically JSON objects
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return false;
  }

  try {
    const parsed = JSON.parse(trimmed);

    // Must be a plain object (not array, null, etc.)
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return false;
    }

    // Check for category-specific keys (high confidence)
    const hasCategorySpecificKey = CATEGORY_SPECIFIC_KEYS.some((key) => key in parsed);
    if (hasCategorySpecificKey) {
      return true;
    }

    // Check for multiple generic keys (lower confidence, need combination)
    const genericKeyCount = GENERIC_KEYS.filter((key) => key in parsed).length;
    if (genericKeyCount >= MIN_GENERIC_KEYS_REQUIRED) {
      return true;
    }

    return false;
  } catch {
    // Not valid JSON
    return false;
  }
}
