import { describe, expect, it } from "vitest";
import { DIFFICULTY, FrameAwaitingSchema, type CharacterSnapshot } from "@mythxengine/types";
import {
  buildStakesAwaiting,
  rollActorOf,
  shouldHoldRoll,
  stakesGateOf,
  type StakesConfirmPolicy,
  type StakesGateInput,
} from "../stakes";

const desperate = { characterId: "hero", ability: "WIT", position: "desperate" };
const risky = { characterId: "hero", ability: "WIT", position: "risky" };

function gate(overrides: Partial<StakesGateInput> = {}): StakesGateInput {
  return {
    toolName: "roll_test",
    input: desperate,
    priorToolNames: [],
    policy: "desperate",
    staked: false,
    positionEffect: true,
    ...overrides,
  };
}

const hero: CharacterSnapshot = {
  id: "hero",
  name: "Marlowe",
  hp: 7,
  maxHp: 7,
  conditions: [],
  isPlayer: true,
  portraitUrl: null,
  stress: { current: 2, max: 9 },
};

describe("shouldHoldRoll — policy × staked × positionEffect × position", () => {
  const policies: StakesConfirmPolicy[] = ["off", "desperate", "always"];
  const cases = policies.flatMap((policy) =>
    [false, true].flatMap((staked) =>
      [true, false].flatMap((positionEffect) =>
        (["desperate", "risky"] as const).map((position) => {
          const expected =
            !staked &&
            positionEffect &&
            (policy === "always" || (policy === "desperate" && position === "desperate"));
          return { policy, staked, positionEffect, position, expected };
        })
      )
    )
  );

  it.each(cases)(
    "policy=$policy staked=$staked positionEffect=$positionEffect position=$position → $expected",
    ({ policy, staked, positionEffect, position, expected }) => {
      const input = position === "desperate" ? desperate : risky;
      expect(shouldHoldRoll(gate({ policy, staked, positionEffect, input }))).toBe(expected);
      // attack follows the same matrix.
      expect(
        shouldHoldRoll(
          gate({
            toolName: "attack",
            policy,
            staked,
            positionEffect,
            input: { attackerId: "hero", defenderId: "ghoul", position },
          })
        )
      ).toBe(expected);
    }
  );

  it("the full matrix is 24 cases", () => {
    expect(cases).toHaveLength(24);
  });

  it("a call without a position is framed risky, the tools' default", () => {
    const input = { characterId: "hero", ability: "WIT" };
    expect(shouldHoldRoll(gate({ input, policy: "desperate" }))).toBe(false);
    expect(shouldHoldRoll(gate({ input, policy: "always" }))).toBe(true);
  });

  it("an unknown position falls back to risky instead of throwing", () => {
    const input = { characterId: "hero", position: "reckless" };
    expect(shouldHoldRoll(gate({ input, policy: "desperate" }))).toBe(false);
  });

  it("holds only roll_test and attack", () => {
    for (const toolName of ["roll_custom_test", "roll_dice", "quick_research", "push_roll"]) {
      expect(stakesGateOf(gate({ toolName, policy: "always" }))).toBe("pass");
    }
  });
});

describe("stakesGateOf — what ran before the roll", () => {
  it("holds after read-only lookups", () => {
    expect(
      stakesGateOf(gate({ priorToolNames: ["quick_research", "get_character", "get_location"] }))
    ).toBe("hold");
    expect(stakesGateOf(gate({ priorToolNames: ["load_skill"], toolName: "attack" }))).toBe("hold");
  });

  it("holds after show_picture, which changes no state (#1291)", () => {
    expect(stakesGateOf(gate({ priorToolNames: ["show_picture", "get_character"] }))).toBe("hold");
  });

  it("a state-changing tool (advance_time) before the roll means no hold: skipped", () => {
    expect(stakesGateOf(gate({ priorToolNames: ["advance_time"] }))).toBe("skipped");
    expect(shouldHoldRoll(gate({ priorToolNames: ["advance_time"] }))).toBe(false);
    expect(stakesGateOf(gate({ priorToolNames: ["quick_research", "tick_clock"] }))).toBe(
      "skipped"
    );
  });

  it("a state change before a roll the policy would not hold is a plain pass", () => {
    expect(stakesGateOf(gate({ input: risky, priorToolNames: ["advance_time"] }))).toBe("pass");
    expect(stakesGateOf(gate({ staked: true, priorToolNames: ["advance_time"] }))).toBe("pass");
  });

  it("only the turn's first roll is held", () => {
    expect(stakesGateOf(gate({ priorToolNames: ["roll_test"] }))).toBe("pass");
    expect(stakesGateOf(gate({ priorToolNames: ["attack"], policy: "always" }))).toBe("pass");
  });
});

describe("rollActorOf", () => {
  it("matches the tester by id, the attacker by name, and no one outside the party", () => {
    expect(rollActorOf("roll_test", { characterId: "hero" }, [hero])).toBe(hero);
    expect(rollActorOf("attack", { attackerId: "marlowe", defenderId: "x" }, [hero])).toBe(hero);
    expect(rollActorOf("attack", { attackerId: "ghoul", defenderId: "hero" }, [hero])).toBe(
      undefined
    );
    expect(rollActorOf("roll_test", {}, [hero])).toBe(undefined);
  });
});

describe("buildStakesAwaiting", () => {
  it("frames a test: attempt, stakes, ability · DC, and a valid awaiting", () => {
    const awaiting = buildStakesAwaiting(
      {
        toolName: "roll_test",
        input: { ...desperate, skill: "athletics", difficulty: "hard", effectLevel: "great" },
      },
      hero,
      "  Leap the chasm "
    );
    expect(awaiting).toMatchObject({
      kind: "stakes_confirm",
      actorId: "hero",
      attempt: "Leap the chasm",
      stakes: {
        position: "desperate",
        effect: "great",
        ability: "WIT",
        skill: "athletics",
        difficulty: "DC 16",
      },
      testLabel: "WIT · DC 16",
      traumaCertain: false,
    });
    expect(awaiting.decisionId).toEqual(expect.any(String));
    expect(FrameAwaitingSchema.parse(awaiting)).toEqual(awaiting);
  });

  it("defaults the stakes the way the tools do: risky, standard, DC 12", () => {
    const awaiting = buildStakesAwaiting(
      { toolName: "roll_test", input: { characterId: "hero" } },
      hero,
      "Try it"
    );
    expect(awaiting.stakes).toEqual({ position: "risky", effect: "standard", difficulty: "DC 12" });
    expect(awaiting.testLabel).toBe("DC 12");
  });

  it.each([
    ["easy", DIFFICULTY.EASY],
    ["standard", DIFFICULTY.STANDARD],
    ["hard", DIFFICULTY.HARD],
    ["extreme", DIFFICULTY.EXTREME],
  ] as const)("a %s roll_test shows its DC from DIFFICULTY", (difficulty, dc) => {
    const awaiting = buildStakesAwaiting(
      { toolName: "roll_test", input: { ...desperate, difficulty } },
      hero,
      "Try it"
    );
    expect(awaiting.stakes.difficulty).toBe(`DC ${dc}`);
    expect(awaiting.testLabel).toBe(`WIT · DC ${dc}`);
  });

  it("an unknown difficulty shows as written, with no DC", () => {
    const awaiting = buildStakesAwaiting(
      { toolName: "roll_test", input: { ...desperate, difficulty: "panic" } },
      hero,
      "Try it"
    );
    expect(awaiting.stakes.difficulty).toBe("panic");
    expect(awaiting.testLabel).toBe("WIT · panic");
  });

  it("an attack has no test line", () => {
    const awaiting = buildStakesAwaiting(
      {
        toolName: "attack",
        input: { attackerId: "hero", defenderId: "ghoul", position: "desperate" },
      },
      hero,
      "Charge"
    );
    expect(awaiting.stakes).toEqual({ position: "desperate", effect: "standard" });
    expect(awaiting).not.toHaveProperty("testLabel");
  });

  it("trauma is certain when the actor's stress is already at max", () => {
    const maxed = { ...hero, stress: { current: 9, max: 9 } };
    expect(
      buildStakesAwaiting({ toolName: "roll_test", input: desperate }, maxed, "x").traumaCertain
    ).toBe(true);
    const noTracker: CharacterSnapshot = { ...hero, stress: undefined };
    expect(
      buildStakesAwaiting({ toolName: "roll_test", input: desperate }, noTracker, "x").traumaCertain
    ).toBe(false);
  });

  it("without a party actor, the awaiting names the call's roller", () => {
    const awaiting = buildStakesAwaiting(
      { toolName: "roll_test", input: desperate },
      undefined,
      "x"
    );
    expect(awaiting.actorId).toBe("hero");
  });
});
