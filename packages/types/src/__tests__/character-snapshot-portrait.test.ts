/**
 * The turn log shows each party member's portrait beside their lines, so
 * every character snapshot carries `portraitUrl` — null when it has none.
 */

import { describe, it, expect } from "vitest";
import { CharacterSnapshotSchema } from "../snapshots.js";

const base = {
  id: "rook",
  name: "Rook",
  hp: 7,
  maxHp: 7,
  conditions: [],
  isPlayer: true,
};

describe("CharacterSnapshotSchema.portraitUrl", () => {
  it("defaults to null when absent", () => {
    expect(CharacterSnapshotSchema.parse(base).portraitUrl).toBeNull();
  });

  it("keeps a string url", () => {
    expect(
      CharacterSnapshotSchema.parse({ ...base, portraitUrl: "/media/rook.png" }).portraitUrl
    ).toBe("/media/rook.png");
  });

  it("rejects a non-string", () => {
    expect(CharacterSnapshotSchema.safeParse({ ...base, portraitUrl: 42 }).success).toBe(false);
  });
});
