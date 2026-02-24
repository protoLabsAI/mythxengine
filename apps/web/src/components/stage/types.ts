/**
 * Stage Component Types
 *
 * Types for components preserved from the stage system.
 * Used by CopilotKit interactive actions (showDialogue, showShop).
 */

/**
 * Content for NPC dialogue scenes
 */
export interface DialogueContent {
  /** NPC identifier */
  npcId: string;
  /** Display name of the NPC */
  npcName: string;
  /** Portrait image URL or emoji */
  portrait?: string;
  /** Dialogue text */
  text: string;
  /** Optional response choices */
  responses?: string[];
}

/**
 * Content for shop stage
 */
export interface ShopContent {
  /** Shop display name */
  shopName: string;
  /** Shopkeeper NPC name */
  shopkeeperName?: string;
  /** Shopkeeper portrait URL or emoji */
  shopkeeperPortrait?: string;
  /** Available items */
  items: ShopItemDisplay[];
  /** Player's current gold */
  playerGold: number;
  /** Flavor text */
  flavor?: string;
}

export interface ShopItemDisplay {
  itemId: string;
  name: string;
  description: string;
  price: number;
  quantity: number;
  category: string;
  rarity: string;
}
