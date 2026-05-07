/**
 * Synthetic TurnRecord fixtures for shaper unit tests.
 * These records do NOT need a real database — they exercise the pure
 * shaper functions directly.
 */

import type { TurnRecord } from "../../types.js";
import type { GameplayEventRow } from "@mythxengine/storage";

function makeRow(
  overrides: Partial<GameplayEventRow> & Pick<GameplayEventRow, "event_type" | "payload">
): GameplayEventRow {
  return {
    id: 1,
    session_id: "sess-001",
    turn_id: "turn-abc",
    trace_id: null,
    span_id: null,
    actor: "narrator",
    actor_id: null,
    was_undone: null,
    was_thumbed: null,
    caused_crash: null,
    created_at: 1_700_000_000_000,
    ...overrides,
  };
}

/** A turn with a single narrator output (accepted). */
export const turnWithNarrator: TurnRecord = {
  turn_id: "turn-abc",
  session_id: "sess-001",
  install_id: "install-test",
  system_prompt_hash: "sha256:aabbcc",
  world_pack_id: "drowned-cathedral",
  events: [
    makeRow({
      id: 1,
      event_type: "chat_turn_started",
      actor: "gm",
      payload: JSON.stringify({
        system_prompt_hash: "sha256:aabbcc",
        messages: [
          { role: "system", content: "You are the GM." },
          { role: "user", content: "I look around the room." },
        ],
      }),
    }),
    makeRow({
      id: 2,
      event_type: "narrator_generated",
      actor: "narrator",
      payload: JSON.stringify({ text: "The room is dark and cold." }),
    }),
  ],
  rewards: { regenerated: false, thumbed: null, next_session_within_24h: false },
};

/** A turn with no narrator events (should be filtered out by openai-sft). */
export const turnWithoutNarrator: TurnRecord = {
  turn_id: "turn-nonarr",
  session_id: "sess-001",
  install_id: "install-test",
  system_prompt_hash: null,
  world_pack_id: null,
  events: [
    makeRow({
      id: 10,
      event_type: "dice_rolled",
      actor: "system",
      payload: JSON.stringify({ expression: "2d6", total: 9 }),
    }),
  ],
  rewards: { regenerated: false, thumbed: null, next_session_within_24h: false },
};

/** A turn with a rejected narrator output followed by an accepted one (DPO source). */
export const turnWithRegeneration: TurnRecord = {
  turn_id: "turn-regen",
  session_id: "sess-001",
  install_id: "install-test",
  system_prompt_hash: "sha256:aabbcc",
  world_pack_id: "drowned-cathedral",
  events: [
    makeRow({
      id: 20,
      event_type: "chat_turn_started",
      actor: "gm",
      payload: JSON.stringify({
        messages: [{ role: "user", content: "What do I see?" }],
      }),
    }),
    makeRow({
      id: 21,
      event_type: "narrator_generated",
      actor: "narrator",
      was_undone: 1,
      payload: JSON.stringify({ text: "A blurry description." }),
    }),
    makeRow({
      id: 22,
      event_type: "narrator_generated",
      actor: "narrator",
      was_undone: null,
      payload: JSON.stringify({ text: "Shadows cling to the archway." }),
    }),
  ],
  rewards: { regenerated: true, thumbed: null, next_session_within_24h: false },
};

/** A turn where the only narrator output was undone (no accepted replacement). */
export const turnWithOnlyRejected: TurnRecord = {
  turn_id: "turn-onlybad",
  session_id: "sess-001",
  install_id: "install-test",
  system_prompt_hash: null,
  world_pack_id: null,
  events: [
    makeRow({
      id: 30,
      event_type: "narrator_generated",
      actor: "narrator",
      was_undone: 1,
      payload: JSON.stringify({ text: "This was undone with no replacement." }),
    }),
  ],
  rewards: { regenerated: true, thumbed: null, next_session_within_24h: false },
};

/** A turn with a thumbed narrator output. */
export const turnWithThumbsUp: TurnRecord = {
  turn_id: "turn-thumb",
  session_id: "sess-001",
  install_id: "install-test",
  system_prompt_hash: null,
  world_pack_id: null,
  events: [
    makeRow({
      id: 40,
      event_type: "chat_turn_started",
      actor: "gm",
      payload: JSON.stringify({
        messages: [{ role: "user", content: "Tell me more." }],
      }),
    }),
    makeRow({
      id: 41,
      event_type: "narrator_generated",
      actor: "narrator",
      was_thumbed: 1,
      payload: JSON.stringify({ text: "A great narrator line." }),
    }),
  ],
  rewards: { regenerated: false, thumbed: 1, next_session_within_24h: false },
};
