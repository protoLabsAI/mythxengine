/**
 * #1215: the frame's enemy row and the character and combatant snapshots reject HP values no
 * producer should emit — negative hp, hp above maxHp (healing clamps to max),
 * non-integer values, and a maxHp below 1.
 */

import { describe, it, expect } from "vitest";
import { FrameEnemySchema } from "../frames.js";
import { CharacterSnapshotSchema, CombatantSnapshotSchema } from "../snapshots.js";

const cases = [
  {
    name: "FrameEnemySchema",
    schema: FrameEnemySchema,
    base: { id: "goblin-1", name: "Goblin", hp: 5, maxHp: 7 },
  },
  {
    name: "CharacterSnapshotSchema",
    schema: CharacterSnapshotSchema,
    base: { id: "pc-1", name: "Rook", hp: 5, maxHp: 7, conditions: [], isPlayer: true },
  },
  {
    name: "CombatantSnapshotSchema",
    schema: CombatantSnapshotSchema,
    base: { id: "goblin-1", name: "Goblin", hp: 5, maxHp: 7, initiative: 2, isEnemy: true },
  },
] as const;

for (const { name, schema, base } of cases) {
  describe(name, () => {
    const parse = (hp: number, maxHp: number) => schema.safeParse({ ...base, hp, maxHp });

    it("accepts hp within range", () => {
      expect(parse(5, 7).success).toBe(true);
    });

    it("accepts hp == 0", () => {
      expect(parse(0, 7).success).toBe(true);
    });

    it("accepts hp == maxHp", () => {
      expect(parse(7, 7).success).toBe(true);
    });

    it("accepts the minimum maxHp of 1", () => {
      expect(parse(1, 1).success).toBe(true);
    });

    it("rejects hp < 0", () => {
      const result = parse(-1, 7);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["hp"]);
    });

    it("rejects hp > maxHp with a path of ['hp']", () => {
      const result = parse(8, 7);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["hp"]);
      expect(result.error?.issues[0]?.message).toMatch(/hp must not exceed maxHp/);
    });

    it("rejects non-integer hp", () => {
      const result = parse(2.5, 7);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["hp"]);
    });

    it("rejects non-integer maxHp", () => {
      const result = parse(2, 7.5);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["maxHp"]);
    });

    it("rejects maxHp of 0", () => {
      const result = parse(0, 0);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["maxHp"]);
    });

    it("rejects negative maxHp", () => {
      const result = parse(0, -3);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["maxHp"]);
    });
  });
}
