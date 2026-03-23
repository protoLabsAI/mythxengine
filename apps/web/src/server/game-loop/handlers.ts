/**
 * Game Loop Handlers
 *
 * Server-side handler that:
 * 1. Validates incoming WebSocket messages against protocol types
 * 2. Maps typed PlayerActionMessage variants to shared tool invocations
 * 3. Publishes the action to the EventBus action channel for the game loop service
 * 4. Returns typed ServerResponse messages
 *
 * Routing strategy: each action category maps to a primary tool name.
 * The game loop service (index.ts) handles actual tool execution and publishes
 * ACTION_RESOLVED / ACTION_REJECTED events back to the state channel.
 */

import {
  parsePlayerAction,
  serializeServerResponse,
  type PlayerActionMessage,
  type PlayerActionCategory,
  type ServerResponse,
  type ErrorResponse,
  type ActionResultResponse,
} from "./protocol";
import { getEventBus, Channels, createEvent } from "../eventBus";

// ============================================================================
// Action → Tool name routing
// ============================================================================

/**
 * Maps a PlayerActionMessage to the primary shared tool name to invoke,
 * and constructs the tool input from the typed params.
 *
 * Each mapping targets the most specific tool for the action.
 * custom_tool passes the toolName and input through directly.
 */
function routeActionToTool(
  action: PlayerActionMessage,
  sessionId: string
): { toolName: string; input: Record<string, unknown> } {
  switch (action.action) {
    case "attack":
      return {
        toolName: "attack",
        input: {
          sessionId,
          attackerId: action.params.attackerId,
          defenderId: action.params.targetId,
          // weaponIndex is not easily derived from a name, default to 0
          weaponIndex: 0,
          ...(action.params.modifier !== undefined && {
            advantageSources:
              action.params.modifier > 0
                ? [`modifier:+${action.params.modifier}`]
                : undefined,
            disadvantageSources:
              action.params.modifier < 0
                ? [`modifier:${action.params.modifier}`]
                : undefined,
          }),
        },
      };

    case "move":
      return {
        toolName: "frame_scene",
        input: {
          sessionId,
          location: action.params.destination,
          ...(action.params.characterId && {
            characterId: action.params.characterId,
          }),
        },
      };

    case "dialogue_choice":
      // Use advance_dialogue if a nodeId is present (dialogue already started),
      // otherwise start_dialogue.
      if (action.params.nodeId) {
        return {
          toolName: "advance_dialogue",
          input: {
            sessionId,
            npcId: action.params.npcId,
            nodeId: action.params.nodeId,
            ...(action.params.choiceIndex !== undefined && {
              choiceIndex: action.params.choiceIndex,
            }),
            ...(action.params.text && { text: action.params.text }),
          },
        };
      }
      return {
        toolName: "start_dialogue",
        input: {
          sessionId,
          npcId: action.params.npcId,
          ...(action.params.text && { openingLine: action.params.text }),
        },
      };

    case "free_text":
      return {
        toolName: "submit_player_action",
        input: {
          sessionId,
          text: action.params.text,
          ...(action.params.actorId && { actorId: action.params.actorId }),
        },
      };

    case "use_item":
      return {
        toolName: "use_item",
        input: {
          sessionId,
          itemId: action.params.itemId,
          ...(action.params.characterId && {
            characterId: action.params.characterId,
          }),
          ...(action.params.targetId && {
            targetCharacterId: action.params.targetId,
          }),
        },
      };

    case "rest":
      return {
        toolName: "take_rest",
        input: {
          sessionId,
          restType: action.params.restType,
          ...(action.params.characterId && {
            characterId: action.params.characterId,
          }),
        },
      };

    case "custom_tool":
      return {
        toolName: action.params.toolName,
        input: {
          sessionId,
          ...action.params.input,
        },
      };

    default:
      // Should never reach here — all action variants are handled above
      return { toolName: "unknown", input: { sessionId } };
  }
}

// ============================================================================
// Error helpers
// ============================================================================

function makeError(
  code: ErrorResponse["payload"]["code"],
  message: string,
  hint?: string,
  action?: PlayerActionCategory,
  tool?: string
): ErrorResponse {
  return {
    type: "error",
    payload: { code, message, hint, action, tool },
  };
}

// ============================================================================
// Core handler
// ============================================================================

/**
 * Handle an incoming raw WebSocket message for the game loop channel.
 *
 * @param rawMessage  - Raw JSON string received from the client
 * @param sessionId   - Session ID derived from the WS URL path
 * @param actorId     - Optional actor ID from the WS connection metadata
 * @returns           - Serialised ServerResponse string to send back to the client
 *
 * Side-effects:
 *   - Publishes a PlayerAction event to the EventBus action channel so the
 *     game loop service can invoke the tool and emit ACTION_RESOLVED events.
 */
export function handleGameLoopMessage(
  rawMessage: string,
  sessionId: string,
  actorId?: string
): string {
  // 1. Parse and validate
  const parsed = parsePlayerAction(rawMessage);
  if (!parsed.success) {
    const err = makeError(
      "PARSE_ERROR",
      `Invalid action message: ${parsed.error}`,
      "Ensure the message matches { type: 'action', action: '...', params: {...} }"
    );
    return serializeServerResponse(err);
  }

  const actionMessage = parsed.data;

  // 2. Route to tool
  const { toolName, input } = routeActionToTool(actionMessage, sessionId);

  // 3. Publish to EventBus action channel — game loop service handles execution
  try {
    const eventBus = getEventBus();
    const actionChannel = Channels.action(sessionId);

    eventBus.publish(
      actionChannel,
      createEvent(
        "PLAYER_ACTION",
        actionChannel,
        {
          tool: toolName,
          input,
          sessionId,
          actorId,
        },
        actorId
          ? { type: "client", role: "player", actorId }
          : { type: "client", role: "shared" },
        sessionId
      )
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const error = makeError(
      "TOOL_EXECUTION_FAILED",
      `Failed to queue action: ${message}`,
      "Check server logs for details",
      actionMessage.action,
      toolName
    );
    return serializeServerResponse(error);
  }

  // 4. Acknowledge — the actual result comes asynchronously via the state channel
  const ack: ActionResultResponse = {
    type: "action_result",
    payload: {
      action: actionMessage.action,
      tool: toolName,
      result: { status: "queued" },
      success: true,
    },
  };
  return serializeServerResponse(ack);
}

/**
 * Build a ServerResponse for an ACTION_RESOLVED EventBus event payload.
 *
 * Called by WS bridge code that listens on the session state channel and
 * forwards resolved action results back to connected clients.
 */
export function buildActionResolvedResponse(payload: {
  tool: string;
  result: unknown;
  action?: PlayerActionCategory;
}): ServerResponse {
  const result: ActionResultResponse = {
    type: "action_result",
    payload: {
      action: payload.action ?? ("custom_tool" as PlayerActionCategory),
      tool: payload.tool,
      result: payload.result,
      success: true,
    },
  };
  return result;
}

/**
 * Build a ServerResponse for an ACTION_REJECTED EventBus event payload.
 *
 * Called by WS bridge code that listens on the session state channel and
 * forwards rejected action errors back to connected clients.
 */
export function buildActionRejectedResponse(payload: {
  error: string;
  tool: string;
}): ServerResponse {
  // Determine error code from message content
  let code: ErrorResponse["payload"]["code"] = "TOOL_EXECUTION_FAILED";
  if (payload.error.startsWith("Unknown tool")) {
    code = "UNKNOWN_TOOL";
  } else if (payload.error.startsWith("Invalid input")) {
    code = "INVALID_INPUT";
  }

  return makeError(
    code,
    payload.error,
    code === "UNKNOWN_TOOL"
      ? "Use action 'custom_tool' with a valid toolName from the shared tool registry"
      : code === "INVALID_INPUT"
        ? "Check the params field matches the tool's expected input schema"
        : "The tool encountered an unexpected error. Try again or contact support.",
    undefined,
    payload.tool
  );
}
