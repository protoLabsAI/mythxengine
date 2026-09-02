/**
 * `suggest_actions` — the producer half of the frame action bar (#577).
 *
 * The property that matters is the one the feel-report §(b)1 turns on:
 * stakes ride the chip, so the player reads the odds BEFORE committing.
 * Everything else here is id hygiene, which exists because the frame uses
 * these ids as React keys and to match a picked chip on the next turn.
 */

import { describe, it, expect } from "vitest";
import { suggestActionsTool, type SuggestActionsOutput } from "../scene-framing/suggest-actions.js";

const run = (input: unknown) =>
  suggestActionsTool.handler(
    suggestActionsTool.inputSchema.parse(input),
    {} as never
  ) as Promise<SuggestActionsOutput>;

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
});
