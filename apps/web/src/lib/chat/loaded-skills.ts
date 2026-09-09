import type { ModelMessage } from "ai";

/** Restore prerequisites only when a matching load_skill call succeeded. */
export function loadedSkillsFromMessages(messages: ModelMessage[]): Set<string> {
  const calls = new Map<string, string>();
  const loaded = new Set<string>();
  for (const message of messages) {
    if (message.role !== "assistant" || !Array.isArray(message.content)) continue;
    for (const part of message.content) {
      if (part.type !== "tool-call" || part.toolName !== "load_skill") continue;
      const input = part.input as { name?: unknown } | null;
      if (typeof input?.name === "string") calls.set(part.toolCallId, input.name);
    }
  }
  for (const message of messages) {
    if (message.role !== "tool") continue;
    for (const part of message.content) {
      if (part.type !== "tool-result" || part.toolName !== "load_skill") continue;
      const name = calls.get(part.toolCallId);
      if (!name || part.output.type !== "json") continue;
      const output = part.output.value;
      if (
        output !== null &&
        typeof output === "object" &&
        !Array.isArray(output) &&
        output.status === "ok" &&
        output.name === name
      ) {
        loaded.add(name);
      }
    }
  }
  return loaded;
}
