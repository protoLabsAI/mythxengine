"use client";

/**
 * useArtifactState.ts — Extract artifact data from AI SDK UIMessages
 *
 * Scans message history for tool invocations that produce visual artifacts:
 * - Portraits (showPortrait)
 * - Scene images (showSceneImage)
 * - Item art (showItemArt)
 * - Dice rolls (showDiceRoll)
 * - Inventory changes (showInventoryChange)
 *
 * Returns the latest of each artifact type for display in ArtifactPanel.
 */

import { useMemo } from "react";
import type { UIMessage } from "ai";
import { isToolUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";

export interface ArtifactImage {
  imageUrl: string;
  caption?: string;
  entityName?: string;
  imageType: "scene" | "portrait" | "item";
}

export interface ArtifactDiceRoll {
  expression: string;
  rolls: number[];
  total: number;
  critical?: "success" | "failure" | null;
}

export interface ArtifactInventoryChange {
  characterName: string;
  itemName: string;
  acquired: boolean;
  quantity: number;
  goldChange?: number;
  currentGold?: number;
}

export interface ArtifactState {
  /** Latest portrait image (showPortrait) */
  portrait: ArtifactImage | null;
  /** Latest scene image (showSceneImage) */
  sceneImage: ArtifactImage | null;
  /** Last 3 dice rolls (showDiceRoll) */
  recentDiceRolls: ArtifactDiceRoll[];
  /** Last 5 inventory changes (showInventoryChange) */
  recentInventoryChanges: ArtifactInventoryChange[];
}

type ToolArgs = Record<string, unknown>;

/**
 * Scans UIMessage[] for display tool invocations and extracts artifact state.
 * Only considers completed tool calls (output-available state).
 */
export function useArtifactState(messages: UIMessage[]): ArtifactState {
  return useMemo(() => {
    let portrait: ArtifactImage | null = null;
    let sceneImage: ArtifactImage | null = null;
    const diceRolls: ArtifactDiceRoll[] = [];
    const inventoryChanges: ArtifactInventoryChange[] = [];

    for (const message of messages) {
      if (message.role !== "assistant") continue;

      for (const part of message.parts) {
        if (!isToolUIPart(part)) continue;

        const toolName = getToolName(part);
        const dynamicPart = part as DynamicToolUIPart;
        const state = dynamicPart.state;

        // Only use completed tool calls
        if (state !== "output-available") continue;

        const args = (dynamicPart.input ?? {}) as ToolArgs;

        switch (toolName) {
          case "showPortrait":
            portrait = {
              imageUrl: args.imageUrl as string,
              caption: args.caption as string | undefined,
              entityName: args.entityName as string | undefined,
              imageType: "portrait",
            };
            break;

          case "showSceneImage":
            sceneImage = {
              imageUrl: args.imageUrl as string,
              caption: args.caption as string | undefined,
              entityName: args.entityName as string | undefined,
              imageType: "scene",
            };
            break;

          case "showDiceRoll":
            diceRolls.push({
              expression: args.expression as string,
              rolls: ((args.rolls as string[] | number[]) ?? []).map(Number),
              total: args.total as number,
              critical: args.critical as "success" | "failure" | null | undefined,
            });
            break;

          case "showInventoryChange":
            inventoryChanges.push({
              characterName: args.characterName as string,
              itemName: args.itemName as string,
              acquired: args.acquired as boolean,
              quantity: args.quantity as number,
              goldChange: args.goldChange as number | undefined,
              currentGold: args.currentGold as number | undefined,
            });
            break;
        }
      }
    }

    return {
      portrait,
      sceneImage,
      recentDiceRolls: diceRolls.slice(-3),
      recentInventoryChanges: inventoryChanges.slice(-5),
    };
  }, [messages]);
}
