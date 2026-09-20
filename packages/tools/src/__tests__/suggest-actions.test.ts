/**
 * `suggest_actions` — the producer half of the frame action bar (#577).
 *
 * The property that matters is the one the feel-report §(b)1 turns on:
 * stakes ride the chip, so the player reads the odds BEFORE committing.
 * Everything else here is id hygiene, which exists because the frame uses
 * these ids as React keys and to match a picked chip on the next turn.
 */

import { describe, it, expect, vi } from "vitest";
import { createEmptySession, type SessionState, type ToolContext } from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { suggestActionsTool, type SuggestActionsOutput } from "../scene-framing/suggest-actions.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

function contextFor(rules: RulesContext): ToolContext {
  const sessions = new Map<string, SessionState>([["s1", createEmptySession("s1", "s1")]]);
  return {
    sessions: createSessionManagerDouble(sessions),
    getRules: vi.fn(async () => rules),
  } as unknown as ToolContext;
}

const runIn = (rules: RulesContext, input: unknown) =>
  suggestActionsTool.handler(
    suggestActionsTool.inputSchema.parse(input),
    contextFor(rules)
  ) as Promise<SuggestActionsOutput>;

const run = (input: unknown) => runIn(getDefaultRulesContext(), input);

/** A world without position and effect (a roll-under horror world, say). */
const noPositionEffect = createRulesContext({ mechanics: { fitd: { positionEffect: false } } });

describe("suggest_actions", () => {
  it("carries pre-roll stakes through onto the chip", async () => {
    const out = await run({
      sessionId: "s1",
      actions: [
        {
          label: "Pick the grate lock",
          kind: "custom",
          stakes: { position: "risky", effect: "standard", ability: "WIT", skill: "stealth" },
        },
      ],
    });

    expect(out.actions[0].stakes).toEqual({
      position: "risky",
      effect: "standard",
      ability: "WIT",
      skill: "stealth",
    });
    expect(out.message).toContain("1 with pre-roll stakes");
  });

  it("derives stable, readable ids from labels", async () => {
    const out = await run({
      sessionId: "s1",
      actions: [{ label: "Wade toward the bell" }, { label: "Fall back upstairs" }],
    });

    expect(out.actions.map((a) => a.id)).toEqual([
      "action:wade-toward-the-bell",
      "action:fall-back-upstairs",
    ]);
  });

  it("keeps ids unique when two labels collide", async () => {
    // Duplicate ids would collide as React keys and make a picked chip
    // ambiguous on the next turn.
    const out = await run({
      sessionId: "s1",
      actions: [{ label: "Search" }, { label: "Search" }],
    });

    const ids = out.actions.map((a) => a.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("falls back to a positional id when a label has no usable characters", async () => {
    const out = await run({ sessionId: "s1", actions: [{ label: "…?!" }] });
    expect(out.actions[0].id).toBe("action:option-1");
  });

  it("defaults kind and disabled so the frame contract is always satisfied", async () => {
    const out = await run({ sessionId: "s1", actions: [{ label: "Wait" }] });
    expect(out.actions[0]).toMatchObject({ kind: "custom", disabled: false });
    expect(out.actions[0].stakes).toBeUndefined();
    expect(out.message).not.toContain("pre-roll");
  });

  it("refuses an empty set and caps the list", async () => {
    // Affordances, not a menu — an unbounded list buries the beat.
    expect(() => suggestActionsTool.inputSchema.parse({ sessionId: "s", actions: [] })).toThrow();
    expect(() =>
      suggestActionsTool.inputSchema.parse({
        sessionId: "s",
        actions: Array.from({ length: 7 }, (_, i) => ({ label: `Option ${i}` })),
      })
    ).toThrow();
  });

  it("defaults a missing position or effect the way roll_test does", async () => {
    // A partial stakes object must not cost the turn its chips
    const out = await run({
      sessionId: "s1",
      actions: [
        { label: "Pick the lock", stakes: { position: "desperate", ability: "WIT" } },
        { label: "Bluff", stakes: { effect: "great", skill: "deceive" } },
        { label: "Wait" },
      ],
    });

    expect(out.actions[0].stakes).toEqual({
      position: "desperate",
      effect: "standard",
      ability: "WIT",
    });
    expect(out.actions[1].stakes).toEqual({ position: "risky", effect: "great", skill: "deceive" });
    expect(out.actions[2].stakes).toBeUndefined();
    expect(out.message).toContain("3 actions (2 with pre-roll stakes)");
  });

  it("keeps the default framing when the world's rules won't load", async () => {
    // The frame has no affordances at all if this throws, so a broken pack
    // costs the turn its chips
    const ctx = contextFor(getDefaultRulesContext());
    (ctx.getRules as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("world pack is not JSON")
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const out = (await suggestActionsTool.handler(
      suggestActionsTool.inputSchema.parse({
        sessionId: "s1",
        actions: [{ label: "Pick the lock", stakes: { ability: "WIT", difficulty: "hard" } }],
      }),
      ctx
    )) as SuggestActionsOutput;

    expect(out.actions[0].stakes).toEqual({
      position: "risky",
      effect: "standard",
      ability: "WIT",
      difficulty: "hard",
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("refuses an unknown session", async () => {
    await expect(run({ sessionId: "nope", actions: [{ label: "Wait" }] })).rejects.toThrow(
      "Session not found: nope"
    );
  });
});

describe("suggest_actions in a world without position and effect", () => {
  it("drops position and effect and keeps the test line as the stakes", async () => {
    const out = await runIn(noPositionEffect, {
      sessionId: "s1",
      actions: [
        {
          label: "Force the airlock",
          stakes: { position: "desperate", effect: "great", ability: "STR", difficulty: "hard" },
        },
        { label: "Look around" },
      ],
    });

    // The chip still shows the test, so the player reads the odds first
    expect(out.actions[0].stakes).toEqual({ ability: "STR", difficulty: "hard" });
    expect(out.actions[0].hint).toBeUndefined();
    expect(out.message).toContain("2 actions (1 with pre-roll stakes)");
  });

  it("keeps the GM's hint alongside the test line", async () => {
    const out = await runIn(noPositionEffect, {
      sessionId: "s1",
      actions: [
        {
          label: "Sprint for the lift",
          hint: "Two rounds before the doors seal",
          stakes: { position: "risky", skill: "athletics", difficulty: "hard" },
        },
      ],
    });

    expect(out.actions[0]).toMatchObject({
      hint: "Two rounds before the doors seal",
      stakes: { skill: "athletics", difficulty: "hard" },
    });
  });

  it("drops stakes that held only position and effect", async () => {
    const out = await runIn(noPositionEffect, {
      sessionId: "s1",
      actions: [{ label: "Hide", stakes: { position: "controlled", effect: "limited" } }],
    });

    expect(out.actions[0].stakes).toBeUndefined();
    expect(out.message).not.toContain("pre-roll");
  });
});
