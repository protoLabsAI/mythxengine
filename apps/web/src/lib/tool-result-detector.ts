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
  // Generic tool responses
  generic: ["success", "result", "error", "message", "data"],
} as const;

/**
 * Flattened list of all known tool result keys
 */
export const ALL_TOOL_RESULT_KEYS = Object.values(TOOL_RESULT_KEYS).flat();

/**
 * Check if content looks like a raw tool result (JSON object)
 *
 * Tool results are JSON objects containing known keys from MCP tool responses.
 * This helps filter out raw JSON from the chat display.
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

    // Check if any known tool result keys are present
    return ALL_TOOL_RESULT_KEYS.some((key) => key in parsed);
  } catch {
    // Not valid JSON
    return false;
  }
}
