/**
 * Repair Item Tool
 *
 * Broken armor protects nothing until it is repaired or replaced (#824).
 * A hit that meets or exceeds its armor value breaks it in worlds with
 * `mechanics.damage.armorBreaks` (#787), and this is the way back: the
 * item kept its identity, so repairing it restores the protection rather
 * than requiring a fresh purchase.
 *
 * What a repair costs — credits, downtime, a workshop, a skill check —
 * is the world's business and the GM's to charge before calling this.
 */

import { z } from "zod";
import {
  defineSharedTool,
  getInventoryItem,
  hasItemizedInventory,
  type CharacterInventory,
} from "@mythxengine/types";
import { EventTypes, emitInventoryEvent } from "../events/index.js";

export const RepairItemInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character whose item is being repaired"),
  itemId: z.string().describe("Item ID to repair (broken armor)"),
});

export type RepairItemInput = z.infer<typeof RepairItemInputSchema>;

export interface RepairItemOutput {
  message: string;
  repaired: {
    itemId: string;
    itemName: string;
    /** The protection it gives again, once worn. */
    armorValue?: number;
  };
}

export const repairItemTool = defineSharedTool({
  name: "repair_item",
  description:
    "Repair a character's broken armor, so it protects again once worn. " +
    "Charge whatever the repair costs in the fiction before calling this — the tool only mends the item.",
  inputSchema: RepairItemInputSchema,
  emits: [EventTypes.ITEM_REPAIRED],

  handler: async (input, ctx): Promise<RepairItemOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    if (!hasItemizedInventory(character)) {
      throw new Error(
        `Character '${character.name}' is in narrative inventory mode. Use upgrade_inventory first, ` +
          `then equip armor: a narrative character's armor is a description, not an item to repair.`
      );
    }

    const inventory = character.inventory as CharacterInventory;
    const item = getInventoryItem(inventory, input.itemId);
    if (!item) {
      throw new Error(`Item not found: ${input.itemId}`);
    }

    const armor = item as typeof item & { broken?: boolean; armorValue?: number };
    if (!armor.broken) {
      throw new Error(`${item.name} isn't broken.`);
    }

    delete armor.broken;
    await ctx.sessions.save(session);

    emitInventoryEvent(
      ctx.eventBus,
      input.sessionId,
      EventTypes.ITEM_REPAIRED,
      {
        characterId: input.characterId,
        characterName: character.name,
        itemId: item.id,
        itemName: item.name,
        ...(armor.armorValue !== undefined ? { armorValue: armor.armorValue } : {}),
      },
      "repair_item"
    );

    return {
      message: `${character.name} repaired ${item.name}`,
      repaired: {
        itemId: item.id,
        itemName: item.name,
        ...(armor.armorValue !== undefined ? { armorValue: armor.armorValue } : {}),
      },
    };
  },
});
