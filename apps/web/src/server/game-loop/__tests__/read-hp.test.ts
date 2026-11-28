/**
 * #1215: the snapshot's HP pair feeds the frame's party and enemy rows,
 * which reject hp above maxHp. A missing max must never fall back to a
 * value below the current HP.
 */

import { describe, it, expect } from "vitest";
import { readHp } from "../sync";

describe("readHp", () => {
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
});
