"use client";

import { useCopilotAction } from "@copilotkit/react-core";
import { DialogueStage } from "@/components/stage/DialogueStage";
import { ShopStage } from "@/components/stage/ShopStage";
import { CombatActionForm } from "@/components/interrupts/forms/CombatActionForm";
import { PlayerActionForm } from "@/components/interrupts/forms/PlayerActionForm";
import { ConfirmationForm } from "@/components/interrupts/forms/ConfirmationForm";
import { SelectionForm } from "@/components/interrupts/forms/SelectionForm";
import type { DialogueContent, ShopContent, ShopItemDisplay, PlayerInventoryItem } from "@/components/stage/types";
import type { SelectionOption, InterruptRequest } from "@/components/interrupts/types";

/**
 * Hook to register showDialogue interactive action
 *
 * Displays DialogueStage with response options.
 * Agent blocks until player selects a dialogue response.
 */
function useShowDialogue() {
  useCopilotAction({
    name: "showDialogue",
    description: "Display NPC dialogue with response options. Agent waits for player to select a response.",
    parameters: [
      { name: "npcId", type: "string", description: "NPC identifier", required: true },
      { name: "npcName", type: "string", description: "Display name of the NPC", required: true },
      { name: "portrait", type: "string", description: "Portrait image URL or emoji", required: false },
      { name: "text", type: "string", description: "Dialogue text", required: true },
      { name: "responses", type: "string[]", description: "Response options for the player", required: true },
    ],
    renderAndWaitForResponse: ({ args, respond }) => {
      const content: DialogueContent = {
        npcId: args.npcId as string,
        npcName: args.npcName as string,
        portrait: args.portrait as string | undefined,
        text: args.text as string,
        responses: args.responses as string[],
      };

      const handleSelectResponse = (response: string) => {
        respond?.({ selectedResponse: response });
      };

      return (
        <DialogueStage
          content={content}
          onSelectResponse={handleSelectResponse}
        />
      );
    },
  });
}

/**
 * Hook to register showShop interactive action
 *
 * Displays ShopStage for item purchases.
 * Agent blocks until player buys items or leaves shop.
 */
function useShowShop() {
  useCopilotAction({
    name: "showShop",
    description: "Display shop interface for buying and selling items. Agent waits for player to complete shopping.",
    parameters: [
      { name: "shopName", type: "string", description: "Shop display name", required: true },
      { name: "shopkeeperName", type: "string", description: "Shopkeeper NPC name", required: false },
      { name: "shopkeeperPortrait", type: "string", description: "Shopkeeper portrait URL or emoji", required: false },
      { name: "items", type: "object", description: "Available items array", required: true },
      { name: "playerGold", type: "number", description: "Player's current gold", required: true },
      { name: "flavor", type: "string", description: "Flavor text", required: false },
      { name: "playerInventory", type: "object[]", description: "Player inventory items for selling. Each object has: inventoryItemId, name, description, sellPrice, quantity, category, rarity, equipped (boolean)", required: false },
    ],
    renderAndWaitForResponse: ({ args, respond }) => {
      const content: ShopContent = {
        shopName: args.shopName as string,
        shopkeeperName: args.shopkeeperName as string | undefined,
        shopkeeperPortrait: args.shopkeeperPortrait as string | undefined,
        items: args.items as ShopItemDisplay[],
        playerGold: args.playerGold as number,
        flavor: args.flavor as string | undefined,
        playerInventory: args.playerInventory as PlayerInventoryItem[] | undefined,
      };

      const handleBuy = (item: ShopItemDisplay) => {
        respond?.({ action: "buy", itemId: item.itemId, itemName: item.name, price: item.price });
      };

      const handleSell = (item: PlayerInventoryItem) => {
        respond?.({ action: "sell", inventoryItemId: item.inventoryItemId, itemName: item.name, sellPrice: item.sellPrice });
      };

      const handleLeave = () => {
        respond?.({ action: "leave" });
      };

      return (
        <ShopStage
          content={content}
          onBuy={handleBuy}
          onSell={handleSell}
          onLeave={handleLeave}
        />
      );
    },
  });
}

/**
 * Hook to register requestCombatAction interactive action
 *
 * Displays CombatActionForm for battle turn actions.
 * Agent blocks until player selects combat action.
 */
function useRequestCombatAction() {
  useCopilotAction({
    name: "requestCombatAction",
    description: "Request player to choose a combat action (attack, defend, skill, item, flee). Agent waits for selection.",
    parameters: [
      { name: "prompt", type: "string", description: "Prompt text for the player", required: true },
      { name: "actions", type: "string[]", description: "Available action types", required: false },
    ],
    renderAndWaitForResponse: ({ args, respond }) => {
      const interrupt: InterruptRequest = {
        id: "copilot-combat-action",
        type: "CHOOSE_COMBAT_ACTION" as const,
        prompt: args.prompt as string,
        timestamp: Date.now(),
        context: {
          actions: args.actions as string[] | undefined,
        },
      };

      const handleSubmit = (response: unknown) => {
        respond?.(response);
      };

      const handleCancel = () => {
        respond?.({ cancelled: true });
      };

      return (
        <CombatActionForm
          interrupt={interrupt}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      );
    },
  });
}

/**
 * Hook to register requestPlayerAction interactive action
 *
 * Displays PlayerActionForm for free-form action input.
 * Agent blocks until player enters action.
 */
function useRequestPlayerAction() {
  useCopilotAction({
    name: "requestPlayerAction",
    description: "Request player to enter a free-form action. Agent waits for input.",
    parameters: [
      { name: "prompt", type: "string", description: "Prompt text for the player", required: true },
    ],
    renderAndWaitForResponse: ({ args, respond }) => {
      const interrupt: InterruptRequest = {
        id: "copilot-player-action",
        type: "PROPOSE_ACTION" as const,
        prompt: args.prompt as string,
        timestamp: Date.now(),
        context: {},
      };

      const handleSubmit = (response: unknown) => {
        respond?.(response);
      };

      const handleCancel = () => {
        respond?.({ cancelled: true });
      };

      return (
        <PlayerActionForm
          interrupt={interrupt}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      );
    },
  });
}

/**
 * Hook to register requestConfirmation interactive action
 *
 * Displays ConfirmationForm for yes/no choices.
 * Agent blocks until player confirms or denies.
 */
function useRequestConfirmation() {
  useCopilotAction({
    name: "requestConfirmation",
    description: "Request yes/no confirmation from player. Agent waits for response.",
    parameters: [
      { name: "prompt", type: "string", description: "Prompt text for the player", required: true },
      { name: "defaultAnswer", type: "boolean", description: "Default answer (true = yes)", required: false },
    ],
    renderAndWaitForResponse: ({ args, respond }) => {
      const interrupt: InterruptRequest = {
        id: "copilot-confirmation",
        type: "CONFIRMATION" as const,
        prompt: args.prompt as string,
        timestamp: Date.now(),
        context: {
          defaultAnswer: args.defaultAnswer as boolean | undefined,
        },
      };

      const handleSubmit = (response: unknown) => {
        respond?.(response);
      };

      const handleCancel = () => {
        respond?.({ cancelled: true });
      };

      return (
        <ConfirmationForm
          interrupt={interrupt}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      );
    },
  });
}

/**
 * Hook to register requestSelection interactive action
 *
 * Displays SelectionForm for multiple-choice selection.
 * Agent blocks until player selects an option.
 */
function useRequestSelection() {
  useCopilotAction({
    name: "requestSelection",
    description: "Request player to select from multiple choices. Agent waits for selection.",
    parameters: [
      { name: "prompt", type: "string", description: "Prompt text for the player", required: true },
      { name: "options", type: "object", description: "Selection options array", required: true },
    ],
    renderAndWaitForResponse: ({ args, respond }) => {
      const interrupt: InterruptRequest = {
        id: "copilot-selection",
        type: "SELECTION" as const,
        prompt: args.prompt as string,
        timestamp: Date.now(),
        context: {
          options: args.options as SelectionOption[],
        },
      };

      const handleSubmit = (result: unknown) => {
        respond?.(result);
      };

      const handleCancel = () => {
        respond?.({ cancelled: true });
      };

      return (
        <SelectionForm
          interrupt={interrupt}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
        />
      );
    },
  });
}

/**
 * Wrapper component that registers all game interaction actions
 *
 * Mount this inside the CopilotKit provider to enable all interactive actions.
 * These actions use renderAndWaitForResponse to block the agent until player responds.
 */
export function GameInteractionActions() {
  useShowDialogue();
  useShowShop();
  useRequestCombatAction();
  useRequestPlayerAction();
  useRequestConfirmation();
  useRequestSelection();

  return null;
}
