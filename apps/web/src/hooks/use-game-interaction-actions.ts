"use client";

import React, { useCallback } from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { DialogueStage } from "@/components/stage/DialogueStage";
import { ShopStage } from "@/components/stage/ShopStage";
import { CombatActionForm } from "@/components/interrupts/forms/CombatActionForm";
import { PlayerActionForm } from "@/components/interrupts/forms/PlayerActionForm";
import { ConfirmationForm } from "@/components/interrupts/forms/ConfirmationForm";
import { SelectionForm } from "@/components/interrupts/forms/SelectionForm";
import type { InterruptRequest, SelectionOption } from "@/components/interrupts/types";
import type {
  DialogueContent,
  ShopContent,
  ShopItemDisplay,
  PlayerInventoryItem,
} from "@/components/stage/types";

// ─── Types ──────────────────────────────────────────────────────────────────

type AddToolOutputFn = (options: {
  tool: string;
  toolCallId: string;
  output: unknown;
}) => Promise<void>;

type ActionArgs = Record<string, unknown>;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function isComplete(state: string): boolean {
  return state === "output-available" || state === "output-error" || state === "output-denied";
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * useGameInteractionActions — registers the 6 interactive player-choice actions.
 *
 * Provides renderAndWaitForResponse semantics: the agent pauses at each
 * interactive tool call until the player responds via the `respond()` callback
 * (backed by AI SDK's addToolOutput).
 *
 * Registered actions:
 *  - showDialogue          → renders DialogueStage; respond sends chosen response option
 *  - showShop              → renders ShopStage; respond sends buy/sell/leave decision
 *  - requestCombatAction   → renders CombatActionForm; respond sends chosen action
 *  - requestPlayerAction   → renders PlayerActionForm; respond sends free-form text
 *  - requestConfirmation   → renders ConfirmationForm; respond sends yes/no
 *  - requestSelection      → renders SelectionForm; respond sends selected option id
 */
export function useGameInteractionActions(addToolOutput: AddToolOutputFn) {
  const respond = useCallback(
    (tool: string, toolCallId: string, output: unknown) =>
      addToolOutput({ tool, toolCallId, output }),
    [addToolOutput]
  );

  /**
   * Render the appropriate interactive component for a tool call.
   *
   * @param toolName   - Name of the interactive tool (e.g. "showDialogue")
   * @param args       - Parsed input arguments from the agent
   * @param toolCallId - Unique ID of this tool invocation
   * @param state      - Current invocation state from AI SDK
   * @returns A React node for the interactive UI, or null for unknown tools
   */
  const renderInteractiveAction = useCallback(
    (toolName: string, args: ActionArgs, toolCallId: string, state: string): React.ReactNode => {
      switch (toolName) {
        // ─── showDialogue ────────────────────────────────────────────────────
        case "showDialogue": {
          if (isComplete(state)) {
            return React.createElement(
              "div",
              {
                key: toolCallId,
                className:
                  "my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60",
              },
              React.createElement(
                "span",
                {
                  className:
                    "text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]",
                },
                `Dialogue with ${args.npcName as string} completed`
              )
            );
          }

          const dialogueContent: DialogueContent = {
            npcId: args.npcId as string,
            npcName: args.npcName as string,
            portrait: args.portrait as string | undefined,
            text: args.text as string,
            responses: args.responses as string[],
          };

          return React.createElement(
            PixelMotion,
            { key: toolCallId, initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 } },
            React.createElement(DialogueStage, {
              content: dialogueContent,
              onSelectResponse: (response: string) =>
                respond("showDialogue", toolCallId, { selectedResponse: response }),
            })
          );
        }

        // ─── showShop ────────────────────────────────────────────────────────
        case "showShop": {
          if (isComplete(state)) {
            return React.createElement(
              "div",
              {
                key: toolCallId,
                className:
                  "my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60",
              },
              React.createElement(
                "span",
                {
                  className:
                    "text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]",
                },
                `Left ${args.shopName as string}`
              )
            );
          }

          const shopContent: ShopContent = {
            shopName: args.shopName as string,
            shopkeeperName: args.shopkeeperName as string | undefined,
            shopkeeperPortrait: args.shopkeeperPortrait as string | undefined,
            items: args.items as ShopItemDisplay[],
            playerGold: args.playerGold as number,
            flavor: args.flavor as string | undefined,
            playerInventory: args.playerInventory as PlayerInventoryItem[] | undefined,
          };

          return React.createElement(
            PixelMotion,
            { key: toolCallId, initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 } },
            React.createElement(ShopStage, {
              content: shopContent,
              onBuy: (item: ShopItemDisplay) =>
                respond("showShop", toolCallId, {
                  action: "buy",
                  itemId: item.itemId,
                  itemName: item.name,
                  price: item.price,
                }),
              onSell: (item: PlayerInventoryItem) =>
                respond("showShop", toolCallId, {
                  action: "sell",
                  inventoryItemId: item.inventoryItemId,
                  itemName: item.name,
                  sellPrice: item.sellPrice,
                }),
              onLeave: () => respond("showShop", toolCallId, { action: "leave" }),
            })
          );
        }

        // ─── requestCombatAction ─────────────────────────────────────────────
        case "requestCombatAction": {
          if (isComplete(state)) {
            return React.createElement(
              "div",
              {
                key: toolCallId,
                className:
                  "my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60",
              },
              React.createElement(
                "span",
                {
                  className:
                    "text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]",
                },
                "Combat action selected"
              )
            );
          }

          const combatInterrupt: InterruptRequest = {
            id: `tool-${toolCallId}`,
            type: "CHOOSE_COMBAT_ACTION",
            prompt: args.prompt as string,
            timestamp: Date.now(),
            context: {
              actions: args.actions as string[] | undefined,
            },
          };

          return React.createElement(
            PixelMotion,
            { key: toolCallId, initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 } },
            React.createElement(
              "div",
              {
                className:
                  "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--error)]/30 rounded-none",
              },
              React.createElement(
                "div",
                {
                  className:
                    "font-pixel text-[length:var(--typo-body)] text-[var(--foreground)] mb-3",
                },
                args.prompt as string
              ),
              React.createElement(CombatActionForm, {
                interrupt: combatInterrupt,
                onSubmit: (response: unknown) =>
                  respond("requestCombatAction", toolCallId, response),
                onCancel: () => respond("requestCombatAction", toolCallId, { cancelled: true }),
              })
            )
          );
        }

        // ─── requestPlayerAction ─────────────────────────────────────────────
        case "requestPlayerAction": {
          if (isComplete(state)) {
            return React.createElement(
              "div",
              {
                key: toolCallId,
                className:
                  "my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60",
              },
              React.createElement(
                "span",
                {
                  className:
                    "text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]",
                },
                "Action submitted"
              )
            );
          }

          const playerInterrupt: InterruptRequest = {
            id: `tool-${toolCallId}`,
            type: "PROPOSE_ACTION",
            prompt: args.prompt as string,
            timestamp: Date.now(),
            context: {},
          };

          return React.createElement(
            PixelMotion,
            { key: toolCallId, initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 } },
            React.createElement(
              "div",
              {
                className:
                  "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--primary)]/30 rounded-none",
              },
              React.createElement(
                "div",
                {
                  className:
                    "font-pixel text-[length:var(--typo-body)] text-[var(--foreground)] mb-3",
                },
                args.prompt as string
              ),
              React.createElement(PlayerActionForm, {
                interrupt: playerInterrupt,
                onSubmit: (response: unknown) =>
                  respond("requestPlayerAction", toolCallId, response),
                onCancel: () => respond("requestPlayerAction", toolCallId, { cancelled: true }),
              })
            )
          );
        }

        // ─── requestConfirmation ─────────────────────────────────────────────
        case "requestConfirmation": {
          if (isComplete(state)) {
            return React.createElement(
              "div",
              {
                key: toolCallId,
                className:
                  "my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60",
              },
              React.createElement(
                "span",
                {
                  className:
                    "text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]",
                },
                "Confirmation responded"
              )
            );
          }

          const confirmInterrupt: InterruptRequest = {
            id: `tool-${toolCallId}`,
            type: "CONFIRMATION",
            prompt: args.prompt as string,
            timestamp: Date.now(),
            context: {
              defaultAnswer: args.defaultAnswer as boolean | undefined,
            },
          };

          return React.createElement(
            PixelMotion,
            { key: toolCallId, initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 } },
            React.createElement(
              "div",
              {
                className:
                  "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--warning)]/30 rounded-none",
              },
              React.createElement(
                "div",
                {
                  className:
                    "font-pixel text-[length:var(--typo-body)] text-[var(--foreground)] mb-3",
                },
                args.prompt as string
              ),
              React.createElement(ConfirmationForm, {
                interrupt: confirmInterrupt,
                onSubmit: (response: unknown) =>
                  respond("requestConfirmation", toolCallId, response),
                onCancel: () => respond("requestConfirmation", toolCallId, { cancelled: true }),
              })
            )
          );
        }

        // ─── requestSelection ────────────────────────────────────────────────
        case "requestSelection": {
          if (isComplete(state)) {
            return React.createElement(
              "div",
              {
                key: toolCallId,
                className:
                  "my-2 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/20 rounded-none opacity-60",
              },
              React.createElement(
                "span",
                {
                  className:
                    "text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)]",
                },
                "Selection made"
              )
            );
          }

          const selectionInterrupt: InterruptRequest = {
            id: `tool-${toolCallId}`,
            type: "SELECTION",
            prompt: args.prompt as string,
            timestamp: Date.now(),
            context: {
              options: args.options as SelectionOption[],
            },
          };

          return React.createElement(
            PixelMotion,
            { key: toolCallId, initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 } },
            React.createElement(
              "div",
              {
                className:
                  "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--accent)]/30 rounded-none",
              },
              React.createElement(
                "div",
                {
                  className:
                    "font-pixel text-[length:var(--typo-body)] text-[var(--foreground)] mb-3",
                },
                args.prompt as string
              ),
              React.createElement(SelectionForm, {
                interrupt: selectionInterrupt,
                onSubmit: (response: unknown) => respond("requestSelection", toolCallId, response),
                onCancel: () => respond("requestSelection", toolCallId, { cancelled: true }),
              })
            )
          );
        }

        default:
          return null;
      }
    },
    [respond]
  );

  return { renderInteractiveAction };
}
