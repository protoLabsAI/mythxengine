/**
 * Client-Side Tools
 *
 * Two categories:
 *
 * **Display tools** (fire-and-forget): Have an execute function that returns
 * immediately. The client renders a rich UI card from the tool's input args.
 * The agent does NOT wait — it continues streaming after calling these.
 *
 * **Interactive tools** (blocking): Have NO execute function, causing the
 * AI SDK stream to pause and wait for the client to provide a tool result
 * via addToolResult().
 */

import { tool, type ToolSet } from "ai";
import { z } from "zod";

/**
 * All client-side tools (display + interactive).
 *
 * Merged into the ToolSet alongside server-side tools.
 */
export function getClientTools(): ToolSet {
  return {
    // ─── Display Tools (fire-and-forget, render rich cards) ───────────

    showDiceRoll: tool({
      description:
        "Display an animated dice roll card. Call after roll_dice to show the result visually.",
      inputSchema: z.object({
        expression: z.string().describe("Dice expression (e.g. '2d6+3')"),
        rolls: z.array(z.number()).describe("Individual die results"),
        total: z.number().describe("Final total"),
        critical: z
          .enum(["success", "failure"])
          .nullable()
          .optional()
          .describe("Critical result type"),
      }),
      execute: async (args) => args,
    }),

    showTestOutcome: tool({
      description:
        "Display a skill/ability test result card. Call after roll_test to show the outcome visually.",
      inputSchema: z.object({
        characterName: z.string().describe("Character who rolled"),
        skill: z.string().describe("Skill or ability tested"),
        outcome: z
          .enum(["critical_success", "success", "partial", "failure", "critical_failure"])
          .describe("Test outcome"),
        margin: z.number().describe("Roll margin (positive = over target)"),
        position: z
          .enum(["controlled", "risky", "desperate"])
          .optional()
          .describe("Position framing"),
        effect: z.enum(["limited", "standard", "great"]).optional().describe("Effect level"),
        suggestedMoves: z
          .array(z.string())
          .optional()
          .describe("GM move suggestions on partial/failure"),
        roll: z.number().optional().describe("The raw die roll"),
        expression: z.string().optional().describe("Dice expression used"),
        difficulty: z.number().optional().describe("Target difficulty"),
        isGM: z.boolean().optional().describe("Whether to show GM-only info"),
      }),
      execute: async (args) => args,
    }),

    showAttackResult: tool({
      description:
        "Display a combat attack result card. Call after attack to show hit/damage visually.",
      inputSchema: z.object({
        attackerName: z.string().describe("Attacker name"),
        defenderName: z.string().describe("Defender name"),
        hit: z.boolean().describe("Whether the attack hit"),
        damage: z.number().describe("Damage dealt"),
        outcome: z
          .enum(["critical_success", "success", "partial", "failure", "critical_failure"])
          .describe("Attack outcome"),
        defenderHp: z.number().describe("Defender current HP after damage"),
        defenderMaxHp: z.number().describe("Defender max HP"),
        conditionsApplied: z.array(z.string()).optional().describe("Conditions applied"),
        defeated: z.boolean().optional().describe("Whether defender was defeated"),
      }),
      execute: async (args) => args,
    }),

    showCharacterUpdate: tool({
      description:
        "Display a character change card. Call after update_character to show HP/condition/item changes.",
      inputSchema: z.object({
        characterName: z.string().describe("Character name"),
        changes: z.array(z.string()).describe("Summary of changes"),
        hpChange: z.number().optional().describe("HP change amount"),
        currentHp: z.number().optional().describe("Current HP after change"),
        maxHp: z.number().optional().describe("Max HP"),
        conditionsAdded: z.array(z.string()).optional(),
        conditionsRemoved: z.array(z.string()).optional(),
        itemsAdded: z.array(z.string()).optional(),
        itemsRemoved: z.array(z.string()).optional(),
      }),
      execute: async (args) => args,
    }),

    showStressChange: tool({
      description: "Display a stress change card. Call after push_roll or resist_consequence.",
      inputSchema: z.object({
        characterName: z.string().describe("Character name"),
        previousStress: z.number().describe("Stress before change"),
        newStress: z.number().describe("Stress after change"),
        maxStress: z.number().describe("Maximum stress"),
        reason: z.string().describe("Reason for stress change"),
        traumaTriggered: z.boolean().optional(),
        traumaType: z.string().optional(),
      }),
      execute: async (args) => args,
    }),

    showClockTick: tool({
      description: "Display a clock progression card. Call after tick_clock.",
      inputSchema: z.object({
        clockName: z.string().describe("Clock name"),
        previousFilled: z.number().describe("Segments filled before"),
        newFilled: z.number().describe("Segments filled after"),
        totalSegments: z.number().describe("Total segments"),
        type: z.enum(["countdown", "progress"]).describe("Clock type"),
        reason: z.string().optional(),
        completed: z.boolean().optional(),
        triggerEffect: z.string().optional(),
      }),
      execute: async (args) => args,
    }),

    showRestResult: tool({
      description: "Display a rest recovery card. Call after take_rest.",
      inputSchema: z.object({
        restType: z.enum(["short", "long"]).describe("Rest type"),
        durationHours: z.number().describe("Rest duration in hours"),
        results: z
          .array(
            z.object({
              characterName: z.string(),
              hpRecovered: z.number(),
              hpBefore: z.number(),
              hpAfter: z.number(),
              hpMax: z.number(),
              stressRecovered: z.number(),
              stressBefore: z.number(),
              stressAfter: z.number(),
              conditionsCleared: z.array(z.string()),
            })
          )
          .describe("Per-character recovery details"),
        timeAdvanced: z.number().describe("Minutes of game time advanced"),
        message: z.string().optional(),
      }),
      execute: async (args) => args,
    }),

    showInventoryChange: tool({
      description: "Display an inventory change card. Call after buy_item or sell_item.",
      inputSchema: z.object({
        characterName: z.string().describe("Character name"),
        itemName: z.string().describe("Item name"),
        acquired: z.boolean().describe("True if acquired, false if lost/sold"),
        quantity: z.number().describe("Quantity changed"),
        goldChange: z.number().optional(),
        currentGold: z.number().optional(),
      }),
      execute: async (args) => args,
    }),

    showSceneImage: tool({
      description: "Display a generated scene image. Call after generate_scene_image.",
      inputSchema: z.object({
        imageUrl: z.string().describe("Image URL"),
        caption: z.string().optional(),
        entityName: z.string().optional(),
      }),
      execute: async (args) => args,
    }),

    showPortrait: tool({
      description: "Display a generated NPC portrait. Call after generate_portrait.",
      inputSchema: z.object({
        imageUrl: z.string().describe("Image URL"),
        caption: z.string().optional(),
        entityName: z.string().optional(),
      }),
      execute: async (args) => args,
    }),

    showItemArt: tool({
      description: "Display generated item art. Call after generate_item_art.",
      inputSchema: z.object({
        imageUrl: z.string().describe("Image URL"),
        caption: z.string().optional(),
        entityName: z.string().optional(),
      }),
      execute: async (args) => args,
    }),

    revealPrivateInfo: tool({
      description:
        "Reveal private information to a specific player. Only that player sees the content. Others see a generic placeholder. Use for observations, whispers, memories, and intuitions.",
      inputSchema: z.object({
        targetPlayerId: z.string().describe("Player ID who receives the private info"),
        targetCharacterName: z.string().describe("Character name for display"),
        info: z.string().describe("The private information content"),
        category: z
          .enum(["observation", "whisper", "memory", "intuition"])
          .describe("Type of private revelation"),
      }),
      execute: async (args) => args,
    }),

    // ─── Interactive Tools (blocking, wait for player response) ──────
    showDialogue: tool({
      description:
        "Display NPC dialogue with response options. MUST include 2-4 response choices — the player cannot respond without them. Agent pauses until player picks a response.",
      inputSchema: z.object({
        targetPlayerId: z
          .string()
          .optional()
          .describe("PC this NPC addresses. Omit for party-wide dialogue."),
        npcId: z.string().describe("NPC identifier"),
        npcName: z.string().describe("Display name of the NPC"),
        portrait: z.string().optional().describe("Portrait image URL or emoji"),
        text: z.string().describe("Dialogue text"),
        responses: z
          .array(z.string())
          .min(2)
          .describe(
            "2-4 response choices the player can pick from. REQUIRED — without these the player has no way to reply. Include a mix of agreeable, skeptical, and probing options."
          ),
      }),
    }),

    showShop: tool({
      description:
        "Display shop interface for a specific PC. Others see a waiting indicator. Agent waits for player to complete shopping.",
      inputSchema: z.object({
        targetPlayerId: z.string().describe("PC who is shopping"),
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
        playerGold: z.number().describe("This PC's current gold"),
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
          .describe("This PC's inventory items available for selling"),
      }),
    }),

    requestCombatAction: tool({
      description:
        "Request a specific PC to choose a combat action. Others see a waiting indicator. Agent waits for selection.",
      inputSchema: z.object({
        targetPlayerId: z.string().optional().describe("PC whose combat turn it is"),
        prompt: z.string().describe("Prompt text for the PC"),
        actions: z.array(z.string()).optional().describe("Available action types"),
      }),
    }),

    requestConfirmation: tool({
      description:
        "Request yes/no confirmation from a specific PC. Others see a waiting indicator. Agent waits for response.",
      inputSchema: z.object({
        targetPlayerId: z.string().optional().describe("PC who must confirm. Omit for party-wide."),
        prompt: z.string().describe("Prompt text for the PC"),
        defaultAnswer: z.boolean().optional().describe("Default answer (true = yes)"),
      }),
    }),

    requestSelection: tool({
      description:
        "Request a specific PC to select from choices. Others see a waiting indicator. Agent waits for selection.",
      inputSchema: z.object({
        targetPlayerId: z.string().optional().describe("PC who must choose. Omit for party-wide."),
        prompt: z.string().describe("Prompt text for the PC"),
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

    requestPartyActions: tool({
      description:
        "Request actions from players. Each player gets their own prompt and options via playerPrompts. Use for all decision points — party-wide, split-party, or individual moments.",
      inputSchema: z.object({
        prompt: z
          .string()
          .describe(
            "Scene context visible to all players (shown as header above personal prompts)"
          ),
        playerPrompts: z
          .array(
            z.object({
              playerId: z.string().describe("Player ID (from the human/AI player list)"),
              prompt: z.string().describe("Action prompt specific to this player"),
              options: z
                .array(
                  z.object({
                    id: z.string().describe("Option identifier"),
                    label: z.string().describe("Short option label"),
                    description: z.string().optional(),
                  })
                )
                .optional()
                .describe("Predefined options for this player"),
            })
          )
          .describe("Per-player prompts. Each listed player acts; unlisted players wait."),
        allowFreeText: z.boolean().optional().default(true).describe("Allow custom text actions"),
        timeoutSeconds: z.number().optional().default(60).describe("Seconds before auto-timeout"),
      }),
    }),
  };
}
