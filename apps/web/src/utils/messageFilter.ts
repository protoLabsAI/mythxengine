/**
 * messageFilter.ts — Utilities for filtering AI SDK UIMessages
 *
 * Splits messages into:
 * - Narrative messages (chat): user input, assistant text, display tool results
 * - Log messages (game log): tool calls, tool results, internal state changes
 */

import type { UIMessage } from "ai";
import { isTextUIPart } from "ai";

/** Prefix used to identify internal system commands */
const SYSTEM_COMMAND_PREFIX = "[SYSTEM:";

/** Display tools that should render as cards in the chat, not the log */
const DISPLAY_TOOL_NAMES = new Set([
  "showDiceRoll",
  "showTestOutcome",
  "showAttackResult",
  "showCharacterUpdate",
  "showStressChange",
  "showClockTick",
  "showRestResult",
  "showInventoryChange",
  "showSceneImage",
  "showPortrait",
  "showItemArt",
  // Interactive tools (pause stream for player input)
  "showDialogue",
  "showShop",
  "requestCombatAction",
  "requestPlayerAction",
  "requestConfirmation",
  "requestSelection",
]);

/**
 * Returns true if the message is an internal system command.
 */
export function isSystemMessage(message: UIMessage): boolean {
  if (message.role === "system") return true;

  if (message.role === "user") {
    const textParts = message.parts.filter(isTextUIPart);
    if (textParts.length === 0) return false;
    const allText = textParts.map((p) => p.text.trim()).join("");
    return allText.startsWith(SYSTEM_COMMAND_PREFIX);
  }

  return false;
}

/**
 * Returns true if an assistant message has visible narrative content
 * (text or display tool parts), not just internal tool calls.
 */
function hasNarrativeContent(message: UIMessage): boolean {
  if (message.role !== "assistant") return true;

  for (const part of message.parts) {
    // Text content = narrative
    if (isTextUIPart(part) && part.text.trim()) return true;

    // Display/interactive tool parts = visible in chat
    if (
      part.type === "tool-invocation" &&
      "toolInvocation" in part &&
      DISPLAY_TOOL_NAMES.has(
        (part as { toolInvocation: { toolName: string } }).toolInvocation.toolName
      )
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Filter messages for the narrative chat — only user input, assistant prose,
 * and display tool results. Tool calls go to the game log.
 */
export function filterNarrativeMessages(messages: UIMessage[]): UIMessage[] {
  return messages.filter((m) => {
    if (isSystemMessage(m)) return false;
    if (!hasNarrativeContent(m)) return false; // Tool-only assistant messages → game log
    return true;
  });
}

/**
 * Filter messages for the game log — assistant messages that are pure
 * tool activity (no narrative text, no display tools).
 */
export function filterLogMessages(messages: UIMessage[]): UIMessage[] {
  return messages.filter((m) => {
    if (isSystemMessage(m)) return false;
    if (m.role === "user") return false;
    // Assistant messages with only tool calls (no text) → log
    if (m.role === "assistant" && !hasNarrativeContent(m)) return true;
    return false;
  });
}
