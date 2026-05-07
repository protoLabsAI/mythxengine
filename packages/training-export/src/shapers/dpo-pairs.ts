/**
 * DPO pairs shaper.
 *
 * Pairs every `was_undone=1` event (rejected) with its replacement
 * (the next event of the same type in the same session/turn_id, accepted).
 *
 * Output format: { prompt, chosen, rejected, turn_id, session_id }
 *
 * NOTE: This shaper requires Phase 4 to produce real was_undone=1 rows.
 * The shaper logic is implemented here and tested with synthetic data.
 *
 * Spec: docs/finetuning-data-pipeline.md §5.3
 */

import type { TurnRecord, DPOPairLine } from "../types.js";
import type { GameplayEventRow } from "@mythxengine/storage";

interface NarratorGeneratedPayload {
  text?: string;
  trigger?: string;
}

interface ChatTurnStartedPayload {
  messages?: Array<{ role: string; content: string }>;
}

function parsePayload<T>(row: GameplayEventRow): T | null {
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

function extractText(event: GameplayEventRow): string | null {
  const payload = parsePayload<NarratorGeneratedPayload>(event);
  return payload?.text ?? null;
}

/**
 * Build the prompt string from a TurnRecord.
 * Uses the last user message from the chat_turn_started event.
 */
function buildPrompt(record: TurnRecord): string {
  const starterEvent = record.events.find((e) => e.event_type === "chat_turn_started");
  if (!starterEvent) return "";

  const payload = parsePayload<ChatTurnStartedPayload>(starterEvent);
  if (!payload?.messages || payload.messages.length === 0) return "";

  // Find the last user message
  const userMessages = payload.messages.filter((m) => m.role === "user");
  if (userMessages.length === 0) return "";

  return userMessages[userMessages.length - 1].content ?? "";
}

/**
 * Shape one TurnRecord into DPO pairs.
 *
 * Strategy: for each event in the turn that was_undone=1, find the next
 * event of the same type in the same turn that was NOT undone (accepted).
 * That pairing is one DPO sample.
 *
 * Currently only pairs `narrator_generated` events (the primary training
 * target). Other event types can be added here as needed.
 */
export function shapeDPOPairs(record: TurnRecord): DPOPairLine[] {
  const pairs: DPOPairLine[] = [];
  const prompt = buildPrompt(record);

  // Group narrator events in order
  const narratorEvents = record.events.filter(
    (e) => e.event_type === "narrator_generated"
  );

  // For each rejected event, find the next accepted event of the same type
  for (let i = 0; i < narratorEvents.length; i++) {
    const candidate = narratorEvents[i];
    if (candidate.was_undone !== 1) continue;

    const rejectedText = extractText(candidate);
    if (!rejectedText) continue;

    // Find the next narrator event that was NOT undone
    const chosen = narratorEvents.slice(i + 1).find((e) => e.was_undone !== 1);
    if (!chosen) continue;

    const chosenText = extractText(chosen);
    if (!chosenText) continue;

    pairs.push({
      prompt,
      chosen: chosenText,
      rejected: rejectedText,
      turn_id: record.turn_id,
      session_id: record.session_id,
    });
  }

  return pairs;
}

/**
 * Process a stream of TurnRecord lines into DPO pair lines.
 * Only emits turns that contain at least one was_undone pair.
 */
export function* shapeDPOPairsStream(records: Iterable<TurnRecord>): Generator<DPOPairLine> {
  for (const record of records) {
    for (const pair of shapeDPOPairs(record)) {
      yield pair;
    }
  }
}
