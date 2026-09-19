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

  it("refuses stakes missing a position or an effect in a world that uses them", async () => {
    await expect(
      run({
        sessionId: "s1",
        actions: [{ label: "Pick the lock", stakes: { position: "risky", ability: "WIT" } }],
      })
    ).rejects.toThrow('Stakes on "Pick the lock" need both a position and an effect');
  });

  it("refuses an unknown session", async () => {
    await expect(run({ sessionId: "nope", actions: [{ label: "Wait" }] })).rejects.toThrow(
      "Session not found: nope"
    );
  });
});

describe("suggest_actions in a world without position and effect", () => {
  it("drops position and effect and shows the test line as the hint", async () => {
    const out = await runIn(noPositionEffect, {
      sessionId: "s1",
      actions: [
        {
          label: "Force the airlock",
          stakes: { position: "desperate", effect: "great", ability: "STR", difficulty: "hard" },
        },
      ],
    });

    expect(out.actions[0].stakes).toBeUndefined();
    expect(out.actions[0].hint).toBe("STR · hard");
    expect(out.message).not.toContain("pre-roll");
  });

  it("takes stakes with no position or effect at all", async () => {
    const out = await runIn(noPositionEffect, {
      sessionId: "s1",
      actions: [{ label: "Patch the suit", stakes: { skill: "mechanical repair" } }],
    });

    expect(out.actions[0]).toMatchObject({ hint: "mechanical repair" });
    expect(out.actions[0].stakes).toBeUndefined();
  });

  it("keeps the GM's own hint over the test line", async () => {
    const out = await runIn(noPositionEffect, {
      sessionId: "s1",
      actions: [
        {
          label: "Sprint for the lift",
          hint: "Two rounds before the doors seal",
          stakes: { position: "risky", effect: "standard", skill: "athletics" },
        },
      ],
    });

    expect(out.actions[0].hint).toBe("Two rounds before the doors seal");
  });

  it("offers no hint when the stakes held only position and effect", async () => {
    const out = await runIn(noPositionEffect, {
      sessionId: "s1",
      actions: [{ label: "Hide", stakes: { position: "controlled", effect: "limited" } }],
    });

    expect(out.actions[0].hint).toBeUndefined();
    expect(out.actions[0].stakes).toBeUndefined();
  });
});
