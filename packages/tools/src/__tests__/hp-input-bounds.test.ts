/**
 * #1215: the frame's enemy row and party snapshot reject fractional HP and
 * hp above maxHp, so the tools that write HP must refuse those values at the
 * boundary instead of storing a state the frame projection can't parse.
 */

import { describe, it, expect } from "vitest";
import { StartCombatInputSchema } from "../combat/start-combat.js";
import { CreateCharacterInputSchema } from "../characters/create-character.js";
import { ApplyDamageInputSchema } from "../combat/apply-damage.js";

const startCombat = (enemy: Record<string, unknown>) =>
  StartCombatInputSchema.safeParse({
    sessionId: "s1",
    characterIds: ["pc-1"],
    enemies: [{ name: "Goblin", ...enemy }],
  });

describe("start_combat inline enemy HP", () => {
  it("accepts hp == maxHp, hp below maxHp, and either alone", () => {
    expect(startCombat({ hp: 7, maxHp: 7 }).success).toBe(true);
    expect(startCombat({ hp: 3, maxHp: 7 }).success).toBe(true);
    expect(startCombat({ hp: 7 }).success).toBe(true);
    expect(startCombat({ maxHp: 7 }).success).toBe(true);
    expect(startCombat({}).success).toBe(true);
  });

  it("rejects hp above maxHp with a path ending in hp", () => {
    const result = startCombat({ hp: 20, maxHp: 10 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["enemies", 0, "hp"]);
  });

  it("rejects fractional hp and maxHp", () => {
    expect(startCombat({ hp: 7.5 }).success).toBe(false);
    expect(startCombat({ maxHp: 7.5 }).success).toBe(false);
  });
});

describe("create_character HP", () => {
  const parse = (hp: unknown) =>
    CreateCharacterInputSchema.safeParse({ sessionId: "s1", name: "Rook", hp });

  it("accepts an integer hp", () => {
    expect(parse(7).success).toBe(true);
  });

  it("rejects a fractional hp", () => {
    expect(parse(7.5).success).toBe(false);
  });
});

describe("apply_damage amount", () => {
  const parse = (amount: unknown) =>
    ApplyDamageInputSchema.safeParse({ sessionId: "s1", targetId: "goblin", amount });

  it("accepts an integer amount", () => {
    expect(parse(3).success).toBe(true);
  });

  it("rejects a fractional amount", () => {
    expect(parse(2.5).success).toBe(false);
  });
});
