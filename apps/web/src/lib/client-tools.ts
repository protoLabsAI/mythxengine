/**
 * Client-Side Interactive Tools
 *
 * These tools have NO execute function, causing the AI SDK stream to pause
 * and wait for the client to provide a tool result via addToolResult().
 *
 * This is the AI SDK equivalent of CopilotKit's renderAndWaitForResponse.
 * The client renders UI for these tools and submits results when the player
 * makes a choice.
 *
 * Interactive tools:
 * - showDialogue: NPC dialogue with response options
 * - showShop: Item shop with buy/sell/leave actions
 * - requestCombatAction: Combat turn action selection
 * - requestPlayerAction: Free-form action input
 * - requestConfirmation: Yes/no confirmation
 * - requestSelection: Multiple-choice selection
 */

import { tool, type ToolSet } from "ai";
import { z } from "zod";

/**
 * All client-side interactive tools.
 *
 * These are merged into the ToolSet alongside server-side tools.
 * The AI SDK recognizes tools without execute functions as requiring
 * client-side resolution -- the stream pauses until the client submits
 * a tool result.
 */
export function getClientTools(): ToolSet {
  return {
    showDialogue: tool({
      description:
        "Display NPC dialogue with response options. Agent waits for player to select a response.",
      inputSchema: z.object({
        npcId: z.string().describe("NPC identifier"),
        npcName: z.string().describe("Display name of the NPC"),
        portrait: z.string().optional().describe("Portrait image URL or emoji"),
        text: z.string().describe("Dialogue text"),
        responses: z.array(z.string()).describe("Response options for the player"),
      }),
    }),

    showShop: tool({
      description:
        "Display shop interface for buying and selling items. Agent waits for player to complete shopping.",
      inputSchema: z.object({
        shopName: z.string().describe("Shop display name"),
        shopkeeperName: z.string().optional().describe("Shopkeeper NPC name"),
        shopkeeperPortrait: z.string().optional().describe("Shopkeeper portrait URL or emoji"),
        items: z
          .array(
            z.object({
              itemId: z.string(),
              name: z.string(),
              description: z.string(),
              price: z.number(),
              quantity: z.number(),
              category: z.string(),
              rarity: z.string(),
            })
          )
          .describe("Available items for purchase"),
        playerGold: z.number().describe("Player's current gold"),
        flavor: z.string().optional().describe("Flavor text for the shop"),
        playerInventory: z
          .array(
            z.object({
              inventoryItemId: z.string(),
              name: z.string(),
              description: z.string(),
              sellPrice: z.number(),
              quantity: z.number(),
              category: z.string(),
              rarity: z.string(),
              equipped: z.boolean(),
            })
          )
          .optional()
          .describe("Player inventory items available for selling"),
      }),
    }),

    requestCombatAction: tool({
      description:
        "Request player to choose a combat action (attack, defend, skill, item, flee). Agent waits for selection.",
      inputSchema: z.object({
        prompt: z.string().describe("Prompt text for the player"),
        actions: z.array(z.string()).optional().describe("Available action types"),
      }),
    }),

    requestPlayerAction: tool({
      description: "Request player to enter a free-form action. Agent waits for input.",
      inputSchema: z.object({
        prompt: z.string().describe("Prompt text for the player"),
      }),
    }),

    requestConfirmation: tool({
      description: "Request yes/no confirmation from player. Agent waits for response.",
      inputSchema: z.object({
        prompt: z.string().describe("Prompt text for the player"),
        defaultAnswer: z.boolean().optional().describe("Default answer (true = yes)"),
      }),
    }),

    requestSelection: tool({
      description: "Request player to select from multiple choices. Agent waits for selection.",
      inputSchema: z.object({
        prompt: z.string().describe("Prompt text for the player"),
        options: z
          .array(
            z.object({
              id: z.string().describe("Option identifier"),
              label: z.string().describe("Display label"),
              description: z.string().optional().describe("Optional description"),
            })
          )
          .describe("Selection options"),
      }),
    }),
  };
}
