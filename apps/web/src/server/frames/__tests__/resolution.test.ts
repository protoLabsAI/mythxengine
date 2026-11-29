/**
 * resolutionsOf tests — projecting each of the turn's roll_test / attack
 * envelopes onto a FrameResolution (one outcome beat each) (frame-feel-report §(b)2). The
 * envelope already carries the whole beat (tier, GM moves, clock
 * ticks, push gate); these verify the projection is faithful and
 * defensive about errored tool outputs (#549).
 */

import { describe, it, expect } from "vitest";
import { combatActions, resolutionsOf, type ToolResultLike } from "../executor";

/** The single-roll cases below read the turn's one (last) resolution. */
const resolutionOf = (...args: Parameters<typeof resolutionsOf>) => resolutionsOf(...args).at(-1);

function rollTestEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    status: "ok",
    outcome: "failure",
    summary: "Marlowe failed at WIT (hard, controlled)",
    result: {
      character: "Marlowe",
      skill: null,
      ability: "WIT",
      difficulty: 14,
      roll: { natural: 4, total: 8 },
      margin: -6,
      position: "controlled",
      effectLevel: "great",
    },
    state_delta: {
      rng_advanced: true,
      push_available: true,
      clocks_ticked: [
        {
          clockId: "clock:ledger-discovery",
          clockName: "The Leak Spreads",
          previousStage: 1,
          currentStage: 2,
          totalStages: 3,
          reachedDoom: false,
          playerVisible: true,
          narrative: "The Police Precinct 3 holding cells are full. Trust is gone.",
        },
      ],
    },
    suggested_next: {
      gm_moves: ["show_signs_of_doom", "offer_hard_bargain"],
    },
    ...overrides,
  };
}

describe("resolutionsOf in a roll-under world", () => {
  it("labels the target as a target, not a DC", () => {
    // `difficulty` there is the number the roll must come in under
    // (ability + skill + modifiers), not a difficulty class (#781)
    const results: ToolResultLike[] = [
      {
        toolName: "roll_test",
        output: rollTestEnvelope({
          result: { ability: "STR", difficulty: 45, roll: { natural: 12, total: 12 } },
        }),
      },
    ];

    expect(resolutionOf(results, undefined, undefined, true)?.testLabel).toBe("STR · under 45");
    expect(resolutionOf(results, undefined, undefined, false)?.testLabel).toBe("STR · DC 45");
  });

  it("flags the roll as roll-under so the card reads the margin as target − total", () => {
    const results: ToolResultLike[] = [
      {
        toolName: "roll_test",
        output: rollTestEnvelope({
          result: { ability: "STR", difficulty: 45, margin: 33, roll: { natural: 12, total: 12 } },
        }),
      },
    ];

    expect(resolutionOf(results, undefined, undefined, true)?.roll).toEqual({
      natural: 12,
      total: 12,
      margin: 33,
      rollUnder: true,
    });
    expect(resolutionOf(results, undefined, undefined, false)?.roll.rollUnder).toBeUndefined();
  });
});

describe("resolutionsOf", () => {
  it("projects a roll_test envelope: tier, stakes, GM moves, clock ticks, push gate", () => {
    const results: ToolResultLike[] = [{ toolName: "roll_test", output: rollTestEnvelope() }];

    const res = resolutionOf(results);

    expect(res).toBeDefined();
    expect(res?.tier).toBe("failure");
    expect(res?.summary).toContain("Marlowe");
    expect(res?.testLabel).toBe("WIT · DC 14");
    expect(res?.roll).toEqual({ natural: 4, total: 8, margin: -6 });
    expect(res?.position).toBe("controlled");
    expect(res?.effect).toBe("great");
    expect(res?.pushAvailable).toBe(true);
    expect(res?.gmMoves.map((m) => m.id)).toEqual(["show_signs_of_doom", "offer_hard_bargain"]);
    expect(res?.gmMoves[1].label).toBe("OFFER HARD BARGAIN");
    expect(res?.gmMoves[1].description).toMatch(/cost/i);
    expect(res?.clocksTicked).toHaveLength(1);
    expect(res?.clocksTicked[0]).toMatchObject({
      clockId: "clock:ledger-discovery",
      name: "The Leak Spreads",
      hidden: false,
      previousStage: 1,
      currentStage: 2,
      totalStages: 3,
      reachedDoom: false,
    });
  });

  it("REDACTS hidden-clock ticks: no name, stage numbers, doom, or narrative", () => {
    const env = rollTestEnvelope();
    (env.state_delta as { clocks_ticked: Array<Record<string, unknown>> }).clocks_ticked = [
      {
        clockId: "clock:secret",
        clockName: "The Conspiracy Deepens",
        previousStage: 2,
        currentStage: 3,
        totalStages: 3,
        reachedDoom: true,
        playerVisible: false,
        narrative: "GM-only doom text that must never reach the player.",
      },
    ];
    const results: ToolResultLike[] = [{ toolName: "roll_test", output: env }];

    const tick = resolutionOf(results)?.clocksTicked[0];

    expect(tick).toEqual({
      clockId: "clock:secret",
      name: "\u2593\u2593\u2593\u2593\u2593",
      hidden: true,
      reachedDoom: false,
    });
    expect(JSON.stringify(tick)).not.toContain("Conspiracy");
    expect(JSON.stringify(tick)).not.toContain("doom text");
  });

  it("projects an attack envelope with a weapon-vs-defender label and no margin", () => {
    const results: ToolResultLike[] = [
      {
        toolName: "attack",
        output: {
          status: "ok",
          outcome: "partial",
          summary: "Marlowe grazed Enforcer with Iron Knife",
          result: {
            attacker: "Marlowe",
            defender: "Enforcer",
            weapon: "Iron Knife",
            roll: { natural: 11, total: 14 },
            position: "risky",
            effectLevel: "standard",
          },
          state_delta: { rng_advanced: true, hp_delta: -2, defender_defeated: false },
          suggested_next: { gm_moves: ["inflict_harm"] },
        },
      },
    ];

    const res = resolutionOf(results);

    expect(res?.tier).toBe("partial");
    expect(res?.testLabel).toBe("Iron Knife vs Enforcer");
    expect(res?.roll.margin).toBeUndefined();
    expect(res?.pushAvailable).toBe(false);
  });

  it("returns one resolution per roll, in call order", () => {
    const results: ToolResultLike[] = [
      { toolName: "roll_test", output: rollTestEnvelope({ outcome: "failure" }) },
      { toolName: "add_note", output: { ok: true } },
      { toolName: "roll_test", output: rollTestEnvelope({ outcome: "success" }) },
    ];

    expect(resolutionsOf(results).map((r) => r.tier)).toEqual(["failure", "success"]);
  });

  it("skips errored/malformed envelopes and keeps the valid ones", () => {
    const results: ToolResultLike[] = [
      { toolName: "roll_test", output: rollTestEnvelope() },
      { toolName: "roll_test", output: { error: "Character not found: kez" } },
    ];

    expect(resolutionsOf(results).map((r) => r.tier)).toEqual(["failure"]);
  });

  it("returns no resolutions when the turn rolled no dice", () => {
    const results: ToolResultLike[] = [
      { toolName: "start_dialogue", output: { npcName: "Bookkeeper" } },
    ];

    expect(resolutionsOf(results)).toEqual([]);
  });
});

describe("resolutionsOf — the RESIST window (#578)", () => {
  const party = [
    { id: "char:marlowe", name: "Marlowe Kane" },
    { id: "char:kez", name: "Kez" },
  ];

  const failedRoll = {
    toolName: "roll_test",
    output: {
      outcome: "failure",
      summary: "Marlowe failed at WIT",
      result: { characterId: "char:marlowe", roll: { natural: 4, total: 8 }, margin: -6 },
    },
  };

  it("offers a resist when the GM damages the actor after a failed roll", () => {
    const r = resolutionOf(
      [
        failedRoll,
        { toolName: "damage_character", output: { character: "Marlowe Kane", amount: 3 } },
      ],
      party
    );
    expect(r?.resistable).toEqual({ severity: "3 harm", damage: 3 });
  });

  it("names the attacker when the harm came from an enemy swing", () => {
    // "2 harm — Dock Ganger" is a decision the player can weigh; an
    // unlabelled offer is not.
    const r = resolutionOf(
      [
        failedRoll,
        {
          toolName: "attack",
          output: { result: { attacker: "Dock Ganger", defender: "Marlowe Kane", damage: 2 } },
        },
      ],
      party
    );
    expect(r?.resistable?.severity).toBe("2 harm — Dock Ganger");
  });

  it("offers a resist when the resolution IS the enemy attack that connected", () => {
    // Shape 2: there is no later damage call — the attack is the harm.
    const r = resolutionOf(
      [
        {
          toolName: "attack",
          output: {
            outcome: "success",
            summary: "The hook bites",
            result: {
              attacker: "Dock Ganger",
              defender: "Kez",
              damage: 4,
              roll: { natural: 15, total: 18 },
            },
          },
        },
      ],
      party
    );
    expect(r?.resistable).toEqual({ severity: "4 harm — Dock Ganger", damage: 4 });
    // The offer is the defender's: the attack result carries no characterId (#1026)
    expect(r?.actorId).toBe("char:kez");
  });

  it("keeps a party member's own attack on its actorId — no resist, no defender override", () => {
    const r = resolutionOf(
      [
        {
          toolName: "attack",
          output: {
            outcome: "success",
            summary: "Kez guts the ganger",
            result: {
              attacker: "Kez",
              defender: "Dock Ganger",
              damage: 4,
              roll: { natural: 15, total: 18 },
            },
          },
        },
      ],
      party
    );
    expect(r?.resistable).toBeUndefined();
    expect(r?.actorId).toBeUndefined();
  });

  it("counts a graze as resistable harm", () => {
    const r = resolutionOf(
      [
        failedRoll,
        { toolName: "attack", output: { result: { defender: "Marlowe Kane", grazeDamage: 1 } } },
      ],
      party
    );
    expect(r?.resistable?.damage).toBe(1);
  });

  it("offers nothing when the harm landed on someone else", () => {
    const r = resolutionOf(
      [failedRoll, { toolName: "damage_character", output: { character: "Kez", amount: 3 } }],
      party
    );
    expect(r?.resistable).toBeUndefined();
  });

  it("ignores damage that PRECEDED the roll — that belongs to an earlier beat", () => {
    const r = resolutionOf(
      [
        { toolName: "damage_character", output: { character: "Marlowe Kane", amount: 5 } },
        failedRoll,
      ],
      party
    );
    expect(r?.resistable).toBeUndefined();
  });

  it("offers nothing on a success with no consequence, or with no party context", () => {
    const clean = resolutionOf(
      [
        {
          toolName: "roll_test",
          output: {
            outcome: "success",
            result: { characterId: "char:marlowe", roll: { natural: 18, total: 22 } },
          },
        },
      ],
      party
    );
    expect(clean?.resistable).toBeUndefined();

    // No roster → no name to match on; degrade to no offer, never throw.
    const noParty = resolutionOf([
      failedRoll,
      { toolName: "damage_character", output: { character: "Marlowe Kane", amount: 3 } },
    ]);
    expect(noParty?.resistable).toBeUndefined();
  });
});

describe("resolutionsOf — worlds without parts of the FitD layer (#789)", () => {
  const party = [{ id: "char:marlowe", name: "Marlowe Kane" }];
  const fitd = (off: Record<string, boolean>) => ({
    positionEffect: true,
    gmMoves: true,
    stressSpends: true,
    clockAutoTick: true,
    ...off,
  });

  it("carries no stakes when the envelope has no position or effect", () => {
    const envelope = rollTestEnvelope();
    const { position: _p, effectLevel: _e, ...result } = envelope.result;
    const r = resolutionOf(
      [{ toolName: "roll_test", output: { ...envelope, result } }],
      party,
      fitd({ positionEffect: false })
    );
    expect(r).toBeDefined();
    expect(r?.position).toBeUndefined();
    expect(r?.effect).toBeUndefined();
  });

  it("offers no resist in a world without stress spends", () => {
    const results: ToolResultLike[] = [
      {
        toolName: "roll_test",
        output: {
          outcome: "failure",
          summary: "Marlowe failed at WIT",
          result: { characterId: "char:marlowe", roll: { natural: 4, total: 8 }, margin: -6 },
        },
      },
      { toolName: "damage_character", output: { character: "Marlowe Kane", amount: 3 } },
    ];
    expect(resolutionOf(results, party)?.resistable).toEqual({ severity: "3 harm", damage: 3 });
    expect(resolutionOf(results, party, fitd({ stressSpends: false }))?.resistable).toBeUndefined();
  });

  it("drops the stakes from combat's fallback verbs without position and effect", () => {
    const framed = combatActions(fitd({}));
    expect(framed.find((a) => a.id === "attack")?.stakes).toEqual({
      position: "risky",
      effect: "standard",
    });
    const plain = combatActions(fitd({ positionEffect: false }));
    expect(plain.map((a) => a.id)).toEqual(framed.map((a) => a.id));
    expect(plain.every((a) => a.stakes === undefined)).toBe(true);
  });
});
