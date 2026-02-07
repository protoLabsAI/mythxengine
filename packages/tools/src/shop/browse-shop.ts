/**
 * Browse Shop Tool
 *
 * Load shop inventory from a world pack NPC (merchant) or location,
 * and set the stage to "shop" for the UI.
 */

import { z } from "zod";
import { defineSharedTool, hasItemizedInventory, type CharacterInventory } from "@rpg-mcp/types";
import { emitStageChanged } from "../events/emitters.js";

export const BrowseShopInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character who is shopping"),
  npcId: z
    .string()
    .optional()
    .describe("NPC ID of the merchant (looked up from world pack)"),
  locationId: z
    .string()
    .optional()
    .describe("Location ID to find merchants at (alternative to npcId)"),
  shopName: z
    .string()
    .optional()
    .describe("Custom shop name (overrides NPC/location name)"),
  flavor: z
    .string()
    .optional()
    .describe("Flavor text describing the shop atmosphere"),
});

export type BrowseShopInput = z.infer<typeof BrowseShopInputSchema>;

export interface ShopItem {
  itemId: string;
  name: string;
  description: string;
  price: number;
  quantity: number;
  category: string;
  rarity: string;
}

export interface BrowseShopOutput {
  message: string;
  shopName: string;
  shopkeeperName?: string;
  items: ShopItem[];
  playerGold: number;
}

export const browseShopTool = defineSharedTool({
  name: "browse_shop",
  description:
    "Open a shop interface for the player. Loads items from world pack NPC/location data. Sets the stage to 'shop' so the player can browse, buy, and sell items.",
  inputSchema: BrowseShopInputSchema,

  handler: async (input, ctx): Promise<BrowseShopOutput> => {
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
        `Character '${character.name}' needs itemized inventory. Use upgrade_inventory first.`
      );
    }

    const inventory = character.inventory as CharacterInventory;

    // Resolve shop data from world pack
    let shopName = input.shopName ?? "Shop";
    let shopkeeperName: string | undefined;
    let shopkeeperPortrait: string | undefined;
    const shopItems: ShopItem[] = [];

    // World pack type for shop-relevant fields
    type ShopWorldPack = {
      npcs?: Array<{
        id: string;
        name: string;
        narrativeRole?: string;
        locations?: string[];
        images?: { portrait?: { url?: string } };
      }>;
      items?: Array<{
        id: string;
        name: string;
        description?: string;
        value?: number;
        kind?: string;
        rarity?: string;
      }>;
      locations?: Array<{
        id: string;
        name: string;
      }>;
    };

    // Try NPC merchant route
    if (input.npcId && session.worldPackId) {
      const rawPack = await ctx.worldPacks.get(session.worldPackId);
      const worldPack = rawPack as ShopWorldPack | null;
      if (worldPack) {
        const npc = (worldPack.npcs ?? []).find((n) => n.id === input.npcId);
        if (npc) {
          shopkeeperName = npc.name;
          shopName = input.shopName ?? `${npc.name}'s Shop`;
          shopkeeperPortrait = npc.images?.portrait?.url;

          // Load items from world pack that the NPC would sell
          const worldItems = worldPack.items ?? [];
          for (const item of worldItems) {
            shopItems.push({
              itemId: item.id,
              name: item.name,
              description: item.description ?? "",
              price: item.value ?? 10,
              quantity: -1, // unlimited stock
              category: item.kind ?? "misc",
              rarity: item.rarity ?? "common",
            });
          }
        }
      }
    }

    // Try location route (find merchants at location)
    if (shopItems.length === 0 && input.locationId && session.worldPackId) {
      const rawPack = await ctx.worldPacks.get(session.worldPackId);
      const worldPack = rawPack as ShopWorldPack | null;
      if (worldPack) {
        const location = (worldPack.locations ?? []).find(
          (l) => l.id === input.locationId
        );
        if (location) {
          shopName = input.shopName ?? `${location.name} Market`;

          // Find merchant NPCs at this location
          const merchantNpcs = (worldPack.npcs ?? []).filter(
            (n) =>
              n.narrativeRole === "merchant" &&
              (n.locations ?? []).includes(input.locationId!)
          );

          if (merchantNpcs.length > 0) {
            shopkeeperName = merchantNpcs[0].name;
            shopkeeperPortrait = merchantNpcs[0].images?.portrait?.url;
          }

          // Load all world items for location-based shops
          const worldItems = worldPack.items ?? [];
          for (const item of worldItems) {
            shopItems.push({
              itemId: item.id,
              name: item.name,
              description: item.description ?? "",
              price: item.value ?? 10,
              quantity: -1,
              category: item.kind ?? "misc",
              rarity: item.rarity ?? "common",
            });
          }
        }
      }
    }

    // Set stage to "shop"
    emitStageChanged(ctx.eventBus, input.sessionId, {
      stage: "shop",
      content: {
        type: "shop",
        data: {
          shopName,
          shopkeeperName,
          shopkeeperPortrait,
          items: shopItems,
          playerGold: inventory.gold,
          flavor: input.flavor,
        },
      },
      pushHistory: true,
    }, "browse_shop");

    return {
      message: `Opened ${shopName} with ${shopItems.length} items. ${character.name} has ${inventory.gold} gold.`,
      shopName,
      shopkeeperName,
      items: shopItems,
      playerGold: inventory.gold,
    };
  },
});
