"use client";

import { useMemo } from "react";
import { isTextUIPart, isToolUIPart, getToolName } from "ai";
import type { DynamicToolUIPart } from "ai";
import { useGameChat, type UseGameChatReturn } from "./use-game-chat";
import type { UIMessage } from "ai";

// Re-export for convenience
export type { AgentState as RPGAgentState } from "@rpg-mcp/types";

/**
 * A captured system event for display in the game log
 */
export interface SystemEvent {
  /** Unique identifier for the event */
  id: string;
  /** Timestamp when the event was captured */
  timestamp: number;
  /** Display text for the event */
  text: string;
  /** Optional event category */
  category?: "system" | "tool" | "mode";
}

/** Prefix used to identify system messages */
const SYSTEM_PREFIX = "[SYSTEM:";

/**
 * Check if a message's text content starts with the system prefix
 */
function isSystemMessage(message: UIMessage): boolean {
  if (message.role !== "user") return false;
  const text = message.parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join("");
  return text.trimStart().startsWith(SYSTEM_PREFIX);
}

/**
 * Return type for useRpgAgent hook
 */
export interface UseRpgAgentReturn {
  /** Send a text message to the agent */
  sendMessage: UseGameChatReturn["sendMessage"];
  /** All chat messages (including system messages) */
  messages: UseGameChatReturn["messages"];
  /** Chat messages with [SYSTEM:*] user messages filtered out */
  chatMessages: UIMessage[];
  /** System events captured from [SYSTEM:*] messages and tool calls */
  systemEvents: SystemEvent[];
  /** Whether the agent is streaming */
  isStreaming: boolean;
  /** Current chat status */
  status: UseGameChatReturn["status"];
  /** Stop the current response */
  stop: UseGameChatReturn["stop"];
  /** Set messages locally */
  setMessages: UseGameChatReturn["setMessages"];
  /** Add tool output for pending tool call */
  addToolOutput: UseGameChatReturn["addToolOutput"];
  /** Session ID */
  sessionId: string;
  /** World ID */
  worldId: string;
  /** Validation error, if any */
  error: Error | null;
}

/**
 * Hook to access the RPG agent via AI SDK transport.
 *
 * Uses useGameChat internally,
 * which connects to /api/chat with session context in the request body.
 *
 * @param sessionId - The session ID from the URL (required)
 * @param worldId - The world pack ID (required)
 * @returns Object with chat helpers and error if validation fails
 */
export function useRpgAgent(sessionId: string, worldId: string): UseRpgAgentReturn {
  // Validate params without throwing during render
  const validationError = useMemo(() => {
    if (!sessionId || !worldId) {
      return new Error("[useRpgAgent] sessionId and worldId are required");
    }
    return null;
  }, [sessionId, worldId]);

  const chat = useGameChat({
    sessionId,
    worldPackId: worldId,
  });

  // Filter messages: chatMessages excludes [SYSTEM:*] user messages
  const chatMessages = useMemo(() => {
    return chat.messages.filter((msg) => !isSystemMessage(msg));
  }, [chat.messages]);

  // Derive system events from [SYSTEM:*] user messages and tool call results
  const systemEvents = useMemo<SystemEvent[]>(() => {
    const events: SystemEvent[] = [];

    for (const message of chat.messages) {
      // Capture [SYSTEM:*] user messages as system events
      if (message.role === "user" && isSystemMessage(message)) {
        const text = message.parts
          .filter(isTextUIPart)
          .map((p) => p.text)
          .join("")
          .trim();

        // Determine category from message content
        let category: SystemEvent["category"] = "system";
        if (text.includes("SET_PLAY_MODE")) {
          category = "mode";
        }

        events.push({
          id: message.id,
          timestamp: typeof message.createdAt === "number"
            ? message.createdAt
            : message.createdAt instanceof Date
              ? message.createdAt.getTime()
              : Date.now(),
          text,
          category,
        });
      }

      // Capture tool call results from assistant messages
      if (message.role === "assistant") {
        for (const part of message.parts) {
          if (isToolUIPart(part)) {
            const toolName = getToolName(part);
            const dynamicPart = part as DynamicToolUIPart;

            // Only capture server-executed tool results (not display/interactive tools)
            const DISPLAY_TOOLS = new Set([
              "showDiceRoll", "showTestOutcome", "showAttackResult",
              "showCharacterUpdate", "showStressChange", "showClockTick",
              "showRestResult", "showInventoryChange", "showSceneImage",
              "showPortrait", "showItemArt",
            ]);
            const INTERACTIVE_TOOLS = new Set([
              "showDialogue", "showShop", "requestCombatAction",
              "requestPlayerAction", "requestConfirmation", "requestSelection",
            ]);

            if (!DISPLAY_TOOLS.has(toolName) && !INTERACTIVE_TOOLS.has(toolName)) {
              const args = (dynamicPart.input ?? {}) as Record<string, unknown>;
              // Access output safely: it's only present on 'output-available' state
              const outputValue = dynamicPart.state === "output-available"
                ? (dynamicPart as { state: "output-available"; output: unknown }).output
                : undefined;

              // Format tool call as log entry
              let text = toolName;
              if (args.characterName && args.skill && outputValue) {
                const result = outputValue as Record<string, unknown>;
                text = `${toolName}: ${args.characterName} ${args.skill} → ${result.success ? "success" : "failure"}`;
                if (result.roll !== undefined && result.dc !== undefined) {
                  text = `${toolName}: ${args.characterName} ${args.skill} ${result.roll} vs DC ${result.dc} → ${result.success ? "success" : "failure"}`;
                }
              } else if (dynamicPart.state === "output-available" || dynamicPart.state === "output-error") {
                text = `${toolName}: ${dynamicPart.state === "output-error" ? "error" : "done"}`;
              }

              events.push({
                id: `${message.id}-${dynamicPart.toolCallId}`,
                timestamp: typeof message.createdAt === "number"
                  ? message.createdAt
                  : message.createdAt instanceof Date
                    ? message.createdAt.getTime()
                    : Date.now(),
                text,
                category: "tool",
              });
            }
          }
        }
      }
    }

    return events;
  }, [chat.messages]);

  return {
    sendMessage: chat.sendMessage,
    messages: chat.messages,
    chatMessages,
    systemEvents,
    isStreaming: chat.isStreaming,
    status: chat.status,
    stop: chat.stop,
    setMessages: chat.setMessages,
    addToolOutput: chat.addToolOutput,
    sessionId,
    worldId,
    error: validationError ?? (chat.error ? chat.error : null),
  };
}
