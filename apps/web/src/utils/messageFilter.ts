/**
 * messageFilter.ts — Utilities for filtering AI SDK UIMessages in narrative context
 *
 * Filters out system-level messages that should not be displayed in the
 * narrative chat (e.g., [SYSTEM:START], [SYSTEM:SET_PLAY_MODE], etc.)
 */

import type { UIMessage } from "ai";
import { isTextUIPart } from "ai";

/** Prefix used to identify internal system commands */
const SYSTEM_COMMAND_PREFIX = "[SYSTEM:";

/**
 * Returns true if the message is an internal system command that should
 * be hidden from the narrative chat display.
 *
 * Filters:
 * - Messages with role === "system"
 * - User messages where all text parts start with [SYSTEM:...]
 */
export function isSystemMessage(message: UIMessage): boolean {
  if (message.role === "system") return true;

  // Filter user messages that are internal commands (e.g., [SYSTEM:START])
  if (message.role === "user") {
    const textParts = message.parts.filter(isTextUIPart);
    if (textParts.length === 0) return false;
    const allText = textParts.map((p) => p.text.trim()).join("");
    return allText.startsWith(SYSTEM_COMMAND_PREFIX);
  }

  return false;
}

/**
 * Filter an array of UIMessages to include only those that are
 * appropriate for narrative display.
 */
export function filterNarrativeMessages(messages: UIMessage[]): UIMessage[] {
  return messages.filter((m) => !isSystemMessage(m));
}
