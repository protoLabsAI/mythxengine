/**
 * #1215: the snapshot's HP pair feeds the frame's party and enemy rows,
 * which reject hp above maxHp. A missing max must never fall back to a
 * value below the current HP.
 */

import { describe, it, expect } from "vitest";
import { CombatantSnapshotSchema, FrameEnemySchema } from "@mythxengine/types";
import { readHp } from "../sync";

describe("readHp", () => {
  it("reads a stored JSON null hp as absent instead of throwing", () => {
    const stored = JSON.parse('{"hp": null, "maxHp": 12}') as Parameters<typeof readHp>[0];
    expect(readHp(stored)).toEqual({ hp: 0, maxHp: 12 });
    const noMax = JSON.parse('{"hp": null}') as Parameters<typeof readHp>[0];
    expect(readHp(noMax)).toEqual({ hp: 0, maxHp: 10 });
  });

  it("reads the stored {current, max} pair", () => {
    expect(readHp({ hp: { current: 4, max: 12 } })).toEqual({ hp: 4, maxHp: 12 });
  });

  it("falls back to maxHp when the stored pair has no max", () => {
    expect(readHp({ hp: { current: 4 }, maxHp: 8 })).toEqual({ hp: 4, maxHp: 8 });
  });

  it("uses maxHp alongside a plain-number hp", () => {
    expect(readHp({ hp: 5, maxHp: 8 })).toEqual({ hp: 5, maxHp: 8 });
  });

  it("never falls back to a max below the current hp", () => {
    expect(readHp({ hp: 20 })).toEqual({ hp: 20, maxHp: 20 });
    expect(readHp({ hp: { current: 20 } })).toEqual({ hp: 20, maxHp: 20 });
  });

  it("defaults to 0/10 with nothing stored", () => {
    expect(readHp(undefined)).toEqual({ hp: 0, maxHp: 10 });
    expect(readHp({})).toEqual({ hp: 0, maxHp: 10 });
  });

  describe("normalizes a stored pair the frame schemas would reject", () => {
    it("clamps hp stored above its max", () => {
      expect(readHp({ hp: { current: 20, max: 10 } })).toEqual({ hp: 10, maxHp: 10 });
      expect(readHp({ hp: 12, maxHp: 8 })).toEqual({ hp: 8, maxHp: 8 });
    });

    it("rounds fractional values", () => {
      expect(readHp({ hp: { current: 7.4, max: 10.6 } })).toEqual({ hp: 7, maxHp: 11 });
    });

    it("floors negative hp at 0", () => {
      expect(readHp({ hp: { current: -3, max: 10 } })).toEqual({ hp: 0, maxHp: 10 });
    });

    it("raises a max below 1 to 1", () => {
      expect(readHp({ hp: { current: 0, max: 0 } })).toEqual({ hp: 0, maxHp: 1 });
      expect(readHp({ hp: { current: 4, max: -2 } })).toEqual({ hp: 1, maxHp: 1 });
    });

    it("treats non-finite values as missing", () => {
      expect(readHp({ hp: { current: Number.NaN, max: 10 } })).toEqual({ hp: 0, maxHp: 10 });
      expect(readHp({ hp: 4, maxHp: Number.POSITIVE_INFINITY })).toEqual({ hp: 4, maxHp: 10 });
    });

    it.each([
      { current: 20, max: 10 },
      { current: 7.5, max: 10 },
      { current: -1, max: 0 },
      { current: 3, max: 2.2 },
    ])("produces a pair the frame enemy and combatant schemas accept (%o)", (hpPair) => {
      const { hp, maxHp } = readHp({ hp: hpPair });
      expect(FrameEnemySchema.safeParse({ id: "e", name: "E", hp, maxHp }).success).toBe(true);
      expect(
        CombatantSnapshotSchema.safeParse({
          id: "e",
          name: "E",
          hp,
          maxHp,
          initiative: 1,
          isEnemy: true,
        }).success
      ).toBe(true);
    });
  });
});
