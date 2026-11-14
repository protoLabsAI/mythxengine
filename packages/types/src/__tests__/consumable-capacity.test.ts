import { describe, expect, it } from "vitest";
import { ConsumableItemSchema, ItemSchema } from "../game/items.js";
import { CharacterInventorySchema } from "../game/inventory.js";

const base = { id: "stim", name: "Stim", description: "", type: "consumable" };

describe("consumable capacity", () => {
  it("retains one-use defaults and explicit multi-use capacity", () => {
    expect(ConsumableItemSchema.parse(base)).toMatchObject({ uses: 1, maxUses: 1 });
    expect(ItemSchema.parse({ ...base, uses: 3, maxUses: 3 })).toMatchObject({
      uses: 3,
      maxUses: 3,
    });
  });

  it.each([undefined, 1, 2])(
    "rejects uses 3 with capacity %s through inventory parsing",
    (maxUses) => {
      const result = CharacterInventorySchema.safeParse({
        mode: "itemized",
        items: [{ ...base, uses: 3, maxUses }],
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toContainEqual(
          expect.objectContaining({
            path: ["items", 0, "maxUses"],
            message: expect.stringContaining("maxUses must be at least uses"),
          })
        );
      }
    }
  );

  it("keeps capacity across repeated partial-use JSON round trips", () => {
    const item = ConsumableItemSchema.parse({ ...base, uses: 2, maxUses: 3 });
    expect(ItemSchema.parse(JSON.parse(JSON.stringify(item)))).toEqual(item);
    expect(ItemSchema.parse({ ...item, uses: 1 })).toMatchObject({ uses: 1, maxUses: 3 });
  });
});
