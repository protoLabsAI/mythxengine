"use client";

import React from "react";
import type { UIMessage } from "ai";
import { isToolUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";
import { useGameInteractionActions } from "./use-game-interaction-actions";

// ─── Types ───────────────────────────────────────────────────────────────────

type AddToolOutputFn = (options: {
  tool: string;
  toolCallId: string;
  output: unknown;
}) => Promise<void>;

export interface GameEventActionsProps {
  /** AI SDK messages to inspect for pending interactive tool calls */
  messages: UIMessage[];
  /** AI SDK addToolOutput — wired to each respond() callback */
  addToolOutput: AddToolOutputFn;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const INTERACTIVE_TOOLS = new Set([
  "showDialogue",
  "showShop",
  "requestCombatAction",
  "requestPlayerAction",
  "requestConfirmation",
  "requestSelection",
]);

// ─── Hook ────────────────────────────────────────────────────────────────────

/**
 * useGameEventActions — wire-up hook for the GameEventActions component.
 *
 * Scans messages for interactive tool invocations and returns a list of
 * React nodes ready to render.  The calling component just places the nodes
 * in the tree; the hook owns all the respond() wiring.
 */
export function useGameEventActions({ messages, addToolOutput }: GameEventActionsProps) {
  const { renderInteractiveAction } = useGameInteractionActions(addToolOutput);

  const nodes: React.ReactNode[] = [];

  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      if (!isToolUIPart(part)) continue;
      const toolName = getToolName(part);
      if (!INTERACTIVE_TOOLS.has(toolName)) continue;
      const dynamicPart = part as DynamicToolUIPart;
      const node = renderInteractiveAction(
        toolName,
        (dynamicPart.input ?? {}) as Record<string, unknown>,
        dynamicPart.toolCallId,
        dynamicPart.state
      );
      if (node != null) nodes.push(node);
    }
  }

  return { interactiveNodes: nodes };
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * GameEventActions — wrapper component that renders all pending interactive
 * tool UIs (dialogue, shop, combat action, player action, confirmation,
 * selection) inline in the chat stream.
 *
 * Drop this anywhere in the chat message tree and it will handle its own
 * respond() callbacks, unblocking the agent when the player responds.
 *
 * @example
 * ```tsx
 * <GameEventActions messages={messages} addToolOutput={addToolOutput} />
 * ```
 */
export function GameEventActions({ messages, addToolOutput }: GameEventActionsProps) {
  const { interactiveNodes } = useGameEventActions({ messages, addToolOutput });

  if (interactiveNodes.length === 0) return null;

  return React.createElement(React.Fragment, null, ...interactiveNodes);
}
