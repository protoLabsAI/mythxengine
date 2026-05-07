/**
 * Unit tests for the openai-sft and dpo-pairs shapers.
 * Uses synthetic fixture data — no database required.
 */

import { describe, it, expect } from "vitest";
import { shapeOpenAISFT, shapeOpenAISFTStream } from "../shapers/openai-sft.js";
import { shapeDPOPairs, shapeDPOPairsStream } from "../shapers/dpo-pairs.js";
import {
  turnWithNarrator,
  turnWithoutNarrator,
  turnWithRegeneration,
  turnWithOnlyRejected,
  turnWithThumbsUp,
} from "./fixtures/turn-records.js";

// ---------------------------------------------------------------------------
// openai-sft shaper
// ---------------------------------------------------------------------------

describe("shapeOpenAISFT", () => {
  it("returns a line with messages for a turn with a narrator event", () => {
    const result = shapeOpenAISFT(turnWithNarrator);
    expect(result).not.toBeNull();
    expect(result?.messages).toBeDefined();
    const roles = result!.messages.map((m) => m.role);
    expect(roles[roles.length - 1]).toBe("assistant");
    expect(result!.messages[roles.length - 1].content).toBe("The room is dark and cold.");
  });

  it("includes system and user messages from chat_turn_started", () => {
    const result = shapeOpenAISFT(turnWithNarrator);
    expect(result).not.toBeNull();
    const msgs = result!.messages;
    expect(msgs.some((m) => m.role === "system")).toBe(true);
    expect(msgs.some((m) => m.role === "user")).toBe(true);
  });

  it("returns null for a turn with no narrator events", () => {
    expect(shapeOpenAISFT(turnWithoutNarrator)).toBeNull();
  });

  it("uses the last accepted narrator output when there are multiple", () => {
    const result = shapeOpenAISFT(turnWithRegeneration);
    expect(result).not.toBeNull();
    // The accepted (non-undone) narrator line should be chosen
    expect(result!.messages[result!.messages.length - 1].content).toBe(
      "Shadows cling to the archway."
    );
  });

  it("returns null when the only narrator events were all undone", () => {
    expect(shapeOpenAISFT(turnWithOnlyRejected)).toBeNull();
  });

  it("includes thumbed turns in output (no special filtering for was_thumbed)", () => {
    const result = shapeOpenAISFT(turnWithThumbsUp);
    expect(result).not.toBeNull();
    expect(result!.messages[result!.messages.length - 1].content).toBe(
      "A great narrator line."
    );
  });

  it("stream version filters correctly across multiple records", () => {
    const records = [
      turnWithNarrator,
      turnWithoutNarrator,
      turnWithRegeneration,
      turnWithOnlyRejected,
      turnWithThumbsUp,
    ];
    const shaped = [...shapeOpenAISFTStream(records)];
    // Only turns with accepted narrator events should appear
    expect(shaped).toHaveLength(3); // turnWithNarrator, turnWithRegeneration, turnWithThumbsUp
    for (const line of shaped) {
      expect(line.messages).toBeDefined();
      expect(line.messages.length).toBeGreaterThanOrEqual(1);
      expect(line.messages[line.messages.length - 1].role).toBe("assistant");
    }
  });
});

// ---------------------------------------------------------------------------
// dpo-pairs shaper
// ---------------------------------------------------------------------------

describe("shapeDPOPairs", () => {
  it("returns empty array for a turn with no regeneration", () => {
    expect(shapeDPOPairs(turnWithNarrator)).toHaveLength(0);
  });

  it("returns a pair when a rejected narrator event has an accepted replacement", () => {
    const pairs = shapeDPOPairs(turnWithRegeneration);
    expect(pairs).toHaveLength(1);
    const [pair] = pairs;
    expect(pair.rejected).toBe("A blurry description.");
    expect(pair.chosen).toBe("Shadows cling to the archway.");
    expect(pair.turn_id).toBe("turn-regen");
    expect(pair.session_id).toBe("sess-001");
  });

  it("uses the last user message as the prompt", () => {
    const pairs = shapeDPOPairs(turnWithRegeneration);
    expect(pairs[0].prompt).toBe("What do I see?");
  });

  it("returns empty array when only the rejected event exists (no chosen)", () => {
    expect(shapeDPOPairs(turnWithOnlyRejected)).toHaveLength(0);
  });

  it("returns empty array for turns without narrator events", () => {
    expect(shapeDPOPairs(turnWithoutNarrator)).toHaveLength(0);
  });

  it("stream version emits pairs across multiple records", () => {
    const records = [
      turnWithNarrator,
      turnWithoutNarrator,
      turnWithRegeneration,
      turnWithOnlyRejected,
    ];
    const pairs = [...shapeDPOPairsStream(records)];
    // Only turnWithRegeneration produces a pair
    expect(pairs).toHaveLength(1);
    expect(pairs[0].chosen).toBe("Shadows cling to the archway.");
    expect(pairs[0].rejected).toBe("A blurry description.");
  });

  it("output includes required fields: prompt, chosen, rejected, turn_id, session_id", () => {
    const [pair] = shapeDPOPairs(turnWithRegeneration);
    expect(typeof pair.prompt).toBe("string");
    expect(typeof pair.chosen).toBe("string");
    expect(typeof pair.rejected).toBe("string");
    expect(typeof pair.turn_id).toBe("string");
    expect(typeof pair.session_id).toBe("string");
  });
});
