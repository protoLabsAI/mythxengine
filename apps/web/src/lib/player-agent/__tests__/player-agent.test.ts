/**
 * Tests for the player-agent module.
 *
 * The LLM call itself is mocked (we test prompt assembly + history
 * shaping, not provider behavior). Coverage:
 *   - System prompt contains the breivity rule, lane discipline, and
 *     the player-audience rules brief
 *   - PC identity (name, archetype, background, drives) reaches the
 *     prompt
 *   - History is forwarded in order and `gmNarration` is appended as
 *     a trailing user message
 *   - The `ai-player` role is requested from the provider
 *   - `modelOverride` is honored
 *   - Returned utterance is trimmed
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// `getModel` returns an opaque provider object; we don't construct a
// real provider in tests. The `generateText` mock below ignores the
// model argument and returns a stub completion.
vi.mock("@/lib/ai-provider", () => ({
  getModel: vi.fn(() => ({ __mocked: true })),
}));

const generateTextMock = vi.fn(async (_args: unknown) => ({
  text: "  I cross to the bar.  ",
}));
vi.mock("ai", () => ({
  generateText: (args: unknown) => generateTextMock(args),
}));

import { decidePlayerAction } from "../index";
import { getModel } from "@/lib/ai-provider";

beforeEach(() => {
  generateTextMock.mockClear();
  (getModel as unknown as { mockClear: () => void }).mockClear();
});

describe("decidePlayerAction", () => {
  it("returns the LLM utterance trimmed", async () => {
    const result = await decidePlayerAction({
      pc: { name: "Rell", archetype: "scrap-knight" },
      history: [],
      gmNarration: "The tavern door creaks open. Dust drifts in the lamplight.",
    });
    expect(result.utterance).toBe("I cross to the bar.");
  });

  it("requests the ai-player role from the provider", async () => {
    await decidePlayerAction({
      pc: { name: "Rell", archetype: "scrap-knight" },
      history: [],
      gmNarration: "Test.",
    });
    expect(getModel).toHaveBeenCalledWith(undefined, "ai-player");
  });

  it("honors modelOverride", async () => {
    await decidePlayerAction({
      pc: { name: "Rell", archetype: "scrap-knight" },
      history: [],
      gmNarration: "Test.",
      modelOverride: "claude-haiku-4-5-20251001",
    });
    expect(getModel).toHaveBeenCalledWith("claude-haiku-4-5-20251001", "ai-player");
  });

  it("appends gmNarration as the trailing user message after history", async () => {
    const history = [
      { role: "user" as const, content: "GM turn 1 narration." },
      { role: "assistant" as const, content: "I drew my sword." },
    ];
    await decidePlayerAction({
      pc: { name: "Rell", archetype: "scrap-knight" },
      history,
      gmNarration: "GM turn 2 narration.",
    });
    const call = (generateTextMock.mock.calls[0] as unknown as [unknown])[0] as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(call.messages).toEqual([...history, { role: "user", content: "GM turn 2 narration." }]);
  });

  it("system prompt drills brevity and lane discipline", async () => {
    await decidePlayerAction({
      pc: { name: "Rell", archetype: "scrap-knight" },
      history: [],
      gmNarration: "Test.",
    });
    const call = (generateTextMock.mock.calls[0] as unknown as [unknown])[0] as { system: string };
    const sys = call.system;
    expect(sys).toContain("BREVITY RULE");
    expect(sys).toContain("ONE to TWO sentences");
    expect(sys).toContain("Lane discipline");
    expect(sys).toContain("declare an **attempt**");
    expect(sys).toContain("Yes, and");
    // The player-audience rulebook should be embedded at the bottom.
    expect(sys).toContain("Rules you know as a player");
  });

  it("embeds the PC identity, background, and drives into the prompt", async () => {
    await decidePlayerAction({
      pc: {
        name: "Vex Carrow",
        archetype: "shadow-cant adept",
        background: "Sole survivor of the Drum-line burn.",
        drives: ["clear my family's name", "never trust a magistrate"],
      },
      history: [],
      gmNarration: "Test.",
    });
    const call = (generateTextMock.mock.calls[0] as unknown as [unknown])[0] as { system: string };
    expect(call.system).toContain("Vex Carrow");
    expect(call.system).toContain("shadow-cant adept");
    expect(call.system).toContain("Sole survivor of the Drum-line burn.");
    expect(call.system).toContain("clear my family's name; never trust a magistrate");
  });

  it("omits the drives block when no drives are provided", async () => {
    await decidePlayerAction({
      pc: { name: "Rell", archetype: "scrap-knight" },
      history: [],
      gmNarration: "Test.",
    });
    const call = (generateTextMock.mock.calls[0] as unknown as [unknown])[0] as { system: string };
    expect(call.system).not.toContain("Your drives");
  });

  it("caps maxOutputTokens for tight responses", async () => {
    await decidePlayerAction({
      pc: { name: "Rell", archetype: "scrap-knight" },
      history: [],
      gmNarration: "Test.",
    });
    const call = (generateTextMock.mock.calls[0] as unknown as [unknown])[0] as {
      maxOutputTokens?: number;
    };
    expect(call.maxOutputTokens).toBeLessThanOrEqual(200);
  });
});
