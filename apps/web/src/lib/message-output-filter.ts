/**
 * Message Output Filter - Post-processes agent messages
 *
 * Suppresses agent narrative text when stages are active.
 * When the agent calls set_stage tool, the stage component handles all narrative display.
 * The following assistant message explaining the stage is redundant and should be suppressed.
 *
 * This ensures:
 * - Stage-driven content (narrative, dialogue, etc.) is only rendered once in the stage UI
 * - OOC chat remains focused on actual dialogue (user → GM → user)
 * - No duplicate narrative in both stage and chat
 */

/**
 * Minimal message shape matching CopilotKit agent messages.
 * Decoupled from CopilotKit types to avoid import breakage across versions.
 */
interface AgentMessage {
  id: string;
  role: string;
  content?: string | Array<{ type: string; text?: string }> | Record<string, unknown>;
}

/**
 * Check if a message contains a set_stage tool call
 * Looks for tool role messages with "set_stage" in the content
 */
function isSetStageTool(msg: AgentMessage): boolean {
  if (msg.role !== "tool") return false;

  const content = typeof msg.content === "string" ? msg.content : null;
  if (!content) return false;

  try {
    const parsed = JSON.parse(content);
    // Check if this is a set_stage tool result
    return parsed.type === "set_stage" || "stageType" in parsed || "currentStage" in parsed;
  } catch {
    return false;
  }
}

/**
 * Check if message is a narrative response that should be suppressed
 *
 * When agent calls set_stage, it typically follows with an assistant message
 * explaining/narrating what happened. In stage-centric UI, this is redundant
 * because the stage component displays the content.
 *
 * A narrative response is usually:
 * - From assistant role
 * - Non-empty string content (not tool result)
 * - Substantial text (not a quick acknowledgment)
 */
function isNarrativeResponse(msg: AgentMessage): boolean {
  if (msg.role !== "assistant") return false;

  const content = (() => {
    if (typeof msg.content === "string") return msg.content;
    if (Array.isArray(msg.content)) {
      const textPart = msg.content.find((p) => p.type === "text");
      return textPart && "text" in textPart ? textPart.text : null;
    }
    return null;
  })();

  if (!content) return false;

  // Exclude system context and short replies
  if (content.startsWith("[SYSTEM:")) return false;
  if (content.length < 20) return false; // Too short to be narrative

  // Check if it looks like a tool result (JSON)
  const trimmed = content.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      JSON.parse(trimmed);
      return false; // It's JSON, not narrative
    } catch {
      // Not JSON, continue
    }
  }

  return true;
}

/**
 * Filter agent messages to suppress redundant narrative after stage changes
 *
 * Algorithm:
 * 1. Scan messages for set_stage tool calls
 * 2. For each set_stage, find the next assistant message
 * 3. Mark that narrative message for suppression
 * 4. Return filtered message list
 *
 * @param messages - Array of CopilotKit messages from agent
 * @returns Filtered message list with stage-narrative duplicates removed
 */
export function filterStageNarrative<T extends AgentMessage>(messages: T[]): T[] {
  // Track indices of messages to suppress
  const indicesToSuppress = new Set<number>();

  // Scan for set_stage calls and mark following narratives
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];

    if (isSetStageTool(msg)) {
      // Found a set_stage tool call
      // Check next message(s) for narrative to suppress
      for (let j = i + 1; j < messages.length; j++) {
        const nextMsg = messages[j];

        // Skip tool messages (they're filtered anyway)
        if (nextMsg.role === "tool") continue;

        // If next real message is assistant narrative, mark for suppression
        if (isNarrativeResponse(nextMsg)) {
          indicesToSuppress.add(j);
          break; // Only suppress the first narrative after set_stage
        }

        // If next message is user input, don't suppress further (end of sequence)
        if (nextMsg.role === "user") break;

        // If next message is assistant but not narrative, continue checking
        if (nextMsg.role === "assistant" && !isNarrativeResponse(nextMsg)) continue;
      }
    }
  }

  // Filter out suppressed messages
  return messages.filter((_, index) => !indicesToSuppress.has(index));
}

/**
 * Detect if a message looks like a stage content payload
 * (used for filtering display text that should only appear in stage UI)
 */
export function isStageContent(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return false;

  try {
    const parsed = JSON.parse(trimmed);
    // Check for stage content markers
    return (
      "stageType" in parsed ||
      "currentStage" in parsed ||
      "narrative" in parsed ||
      "content" in parsed
    );
  } catch {
    return false;
  }
}
