/**
 * Stage Component Types
 *
 * Types for components preserved from the stage system.
 * Used by AI SDK interactive tools (showDialogue, showShop).
 */

/**
 * Content for NPC dialogue scenes
 */
export interface DialogueContent {
  /** NPC identifier */
  npcId: string;
  /** Display name of the NPC */
  npcName: string;
  /** Portrait image URL (image-only — emoji fallbacks were removed). */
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
  /** Player's inventory items available for selling */
  playerInventory?: PlayerInventoryItem[];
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

/**
 * Player inventory item for the sell panel
 */
export interface PlayerInventoryItem {
  /** Inventory item instance ID */
  inventoryItemId: string;
  name: string;
  description: string;
  /** Sell value (typically 50% of item value) */
  sellPrice: number;
  quantity: number;
  category: string;
  rarity: string;
  /** Whether the item is currently equipped */
  equipped: boolean;
}
