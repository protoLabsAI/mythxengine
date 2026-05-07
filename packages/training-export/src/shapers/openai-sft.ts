/**
 * OpenAI SFT shaper.
 *
 * Consumes canonical TurnRecord lines and emits:
 *   { messages: [{role, content}] }
 *
 * Filter: narrator-only — only turns that contain at least one
 * `narrator_generated` event are emitted. The assistant message is
 * the narrator's text; the user message is reconstructed from the
 * `chat_turn_started` event's messages array (last user message), or
 * falls back to a placeholder if unavailable.
 *
 * Spec: docs/finetuning-data-pipeline.md §5.3
 */

import type { TurnRecord, OpenAISFTLine } from "../types.js";
import type { GameplayEventRow } from "@mythxengine/storage";

interface ChatTurnStartedPayload {
  messages?: Array<{ role: string; content: string }>;
  systemPromptHash?: string;
}

interface NarratorGeneratedPayload {
  text?: string;
}

function parsePayload<T>(row: GameplayEventRow): T | null {
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

/**
 * Shape one TurnRecord into an OpenAI SFT line.
 *
 * Returns null if the turn has no narrator output (filtered out).
 * Skips turns where the narrator text was regenerated (was_undone=1)
 * unless there's also an accepted narrator output.
 */
export function shapeOpenAISFT(record: TurnRecord): OpenAISFTLine | null {
  // Find narrator events that were NOT undone (accepted outputs only).
  const narratorEvents = record.events.filter(
    (e) => e.event_type === "narrator_generated" && e.was_undone !== 1
  );

  if (narratorEvents.length === 0) return null;

  // Use the last accepted narrator output as the assistant message.
  const narratorEvent = narratorEvents[narratorEvents.length - 1];
  const narratorPayload = parsePayload<NarratorGeneratedPayload>(narratorEvent);
  const assistantText = narratorPayload?.text;
  if (!assistantText) return null;

  // Build message list from chat_turn_started payload if available.
  const starterEvent = record.events.find((e) => e.event_type === "chat_turn_started");
  const starterPayload = starterEvent
    ? parsePayload<ChatTurnStartedPayload>(starterEvent)
    : null;

  const messages: OpenAISFTLine["messages"] = [];

  if (starterPayload?.messages && starterPayload.messages.length > 0) {
    // Include all messages from the turn except any trailing assistant messages
    // (we'll add our own assistant message from narrator output).
    for (const msg of starterPayload.messages) {
      const role = msg.role === "user" || msg.role === "system" ? msg.role : null;
      if (role && typeof msg.content === "string") {
        messages.push({ role, content: msg.content });
      }
    }
  }

  messages.push({ role: "assistant", content: assistantText });

  return { messages };
}

/**
 * Process a stream of TurnRecord lines into OpenAI SFT lines.
 * Filters to narrator-only turns.
 */
export function* shapeOpenAISFTStream(
  records: Iterable<TurnRecord>
): Generator<OpenAISFTLine> {
  for (const record of records) {
    const line = shapeOpenAISFT(record);
    if (line !== null) yield line;
  }
}
