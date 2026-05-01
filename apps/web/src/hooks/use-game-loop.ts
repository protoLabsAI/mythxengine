"use client";

/**
 * ⚠️ PARKED — not wired into the play flow.
 *
 * Companion hook to GameLoopView. The chat-first SoloView is the
 * canonical play surface today; page-based scenes are the long-term
 * vision but on hold until the chat loop is dialed in. See
 * `components/views/GameLoopView.tsx` for the full rationale.
 *
 * Don't delete on a dead-code sweep, don't extend on a feature push.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useEventBusContext } from "@/contexts/EventBusContext";
import type {
  PlayerActionMessage,
  ServerResponse,
  ActionResultResponse,
  ErrorResponse,
  StateUpdateResponse,
  NarrativeResponse,
  PlayerActionCategory,
  AttackParams,
  MoveParams,
  DialogueChoiceParams,
  FreeTextParams,
  UseItemParams,
  RestParams,
  CustomToolParams,
} from "@/server/game-loop/protocol";

// ============================================================================
// Types
// ============================================================================

export type { PlayerActionMessage, ServerResponse, PlayerActionCategory };

/**
 * Connection state mirrored from EventBusContext
 */
export type GameLoopConnectionState = "connecting" | "connected" | "disconnected" | "error";

/**
 * Options for the useGameLoop hook
 */
export interface UseGameLoopOptions {
  /** Session ID — must match the EventBusProvider's sessionId */
  sessionId: string;
  /** Optional actor ID for player-targeted events */
  actorId?: string;
  /** Max number of responses to keep in history (default: 100) */
  maxHistory?: number;
}

/**
 * Typed send functions for each action category
 */
export interface GameLoopActions {
  attack: (params: AttackParams) => void;
  move: (params: MoveParams) => void;
  dialogueChoice: (params: DialogueChoiceParams) => void;
  freeText: (params: FreeTextParams) => void;
  useItem: (params: UseItemParams) => void;
  rest: (params: RestParams) => void;
  customTool: (params: CustomToolParams) => void;
}

/**
 * Return type for useGameLoop
 */
export interface UseGameLoopReturn {
  /** Whether the underlying EventBus WS is connected */
  isConnected: boolean;
  /** Detailed connection state */
  connectionState: GameLoopConnectionState;
  /** All received ServerResponse messages (newest last) */
  responses: ServerResponse[];
  /** The most recently received ServerResponse */
  lastResponse: ServerResponse | null;
  /** Most recent error response, if any */
  lastError: ErrorResponse | null;
  /** Most recent action result, if any */
  lastActionResult: ActionResultResponse | null;
  /** Most recent state update, if any */
  lastStateUpdate: StateUpdateResponse | null;
  /** Most recent narrative, if any */
  lastNarrative: NarrativeResponse | null;
  /** Send a raw PlayerActionMessage over the game loop channel */
  sendAction: (action: PlayerActionMessage) => void;
  /** Typed convenience send methods for each action category */
  actions: GameLoopActions;
  /** Clear the response history */
  clearHistory: () => void;
}

// ============================================================================
// EventBus event types for ACTION_RESOLVED / ACTION_REJECTED
// ============================================================================

interface ActionResolvedPayload {
  tool: string;
  result: unknown;
  action?: PlayerActionCategory;
}

interface ActionRejectedPayload {
  error: string;
  tool: string;
}

// ============================================================================
// Hook
// ============================================================================

/**
 * useGameLoop — client hook for the game loop WebSocket channel
 *
 * Integrates with the existing EventBusContext (which manages the WS connection
 * to /ws/game/:sessionId) rather than opening a second WebSocket.
 *
 * Sending:
 *   - Publishes PlayerAction events to `session:{id}:action` via EventBusContext.publish
 *
 * Receiving:
 *   - Subscribes to `session:{id}:state` for ACTION_RESOLVED / ACTION_REJECTED
 *   - Translates EventBus events into typed ServerResponse objects
 *
 * @example
 * ```tsx
 * const { isConnected, actions, lastNarrative, lastError } = useGameLoop({ sessionId });
 *
 * // Attack
 * actions.attack({ attackerId: 'hero', targetId: 'goblin' });
 *
 * // Free text
 * actions.freeText({ text: 'I look around the room' });
 * ```
 */
export function useGameLoop({
  sessionId,
  actorId: _actorId,
  maxHistory = 100,
}: UseGameLoopOptions): UseGameLoopReturn {
  const { subscribe, publish, isConnected, connectionState } = useEventBusContext();

  const [responses, setResponses] = useState<ServerResponse[]>([]);
  const [lastResponse, setLastResponse] = useState<ServerResponse | null>(null);
  const [lastError, setLastError] = useState<ErrorResponse | null>(null);
  const [lastActionResult, setLastActionResult] = useState<ActionResultResponse | null>(null);
  const [lastStateUpdate, setLastStateUpdate] = useState<StateUpdateResponse | null>(null);
  const [lastNarrative, setLastNarrative] = useState<NarrativeResponse | null>(null);

  // Keep maxHistory stable in ref to avoid effect re-runs
  const maxHistoryRef = useRef(maxHistory);
  maxHistoryRef.current = maxHistory;

  // Append a new response and update specialised last-* state
  const handleResponse = useCallback((response: ServerResponse) => {
    setLastResponse(response);
    setResponses((prev: ServerResponse[]) => {
      const next = [...prev, response];
      return next.length > maxHistoryRef.current
        ? next.slice(next.length - maxHistoryRef.current)
        : next;
    });

    switch (response.type) {
      case "error":
        setLastError(response);
        break;
      case "action_result":
        setLastActionResult(response);
        break;
      case "state_update":
        setLastStateUpdate(response);
        break;
      case "narrative":
        setLastNarrative(response);
        break;
    }
  }, []);

  // Subscribe to the state channel to receive ACTION_RESOLVED / ACTION_REJECTED
  useEffect(() => {
    if (!isConnected || !sessionId) return;

    const unsubscribes: Array<() => void> = [];

    // ACTION_RESOLVED → action_result response
    unsubscribes.push(
      subscribe<ActionResolvedPayload>(`session:${sessionId}:state`, (event) => {
        if (event.type === "ACTION_RESOLVED") {
          const payload = event.payload;
          if (!payload || typeof payload !== "object") return;

          const resolved = payload as ActionResolvedPayload;
          const response: ActionResultResponse = {
            type: "action_result",
            payload: {
              action: (resolved.action ?? "custom_tool") as PlayerActionCategory,
              tool: resolved.tool ?? "",
              result: resolved.result,
              success: true,
            },
          };
          handleResponse(response);
        }
      })
    );

    // ACTION_REJECTED → error response
    unsubscribes.push(
      subscribe<ActionRejectedPayload>(`session:${sessionId}:state`, (event) => {
        if (event.type === "ACTION_REJECTED") {
          const payload = event.payload;
          if (!payload || typeof payload !== "object") return;

          const rejected = payload as ActionRejectedPayload;
          const errorText = rejected.error ?? "Unknown error";

          let code: ErrorResponse["payload"]["code"] = "TOOL_EXECUTION_FAILED";
          if (errorText.startsWith("Unknown tool")) {
            code = "UNKNOWN_TOOL";
          } else if (errorText.startsWith("Invalid input")) {
            code = "INVALID_INPUT";
          }

          const response: ErrorResponse = {
            type: "error",
            payload: {
              code,
              message: errorText,
              tool: rejected.tool,
              hint:
                code === "UNKNOWN_TOOL"
                  ? "Use action 'custom_tool' with a valid toolName"
                  : code === "INVALID_INPUT"
                    ? "Check your action params against the expected schema"
                    : "The server encountered an error. See server logs for details.",
            },
          };
          handleResponse(response);
        }
      })
    );

    // ACTION_PROCESSING — emit as a narrative (informational)
    unsubscribes.push(
      subscribe<{ tool: string }>(`session:${sessionId}:state`, (event) => {
        if (event.type === "ACTION_PROCESSING") {
          const payload = event.payload as { tool?: string } | undefined;
          const response: NarrativeResponse = {
            type: "narrative",
            payload: {
              text: `Processing action${payload?.tool ? ` (${payload.tool})` : ""}…`,
              tone: "exposition",
            },
          };
          handleResponse(response);
        }
      })
    );

    return () => {
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [sessionId, isConnected, subscribe, handleResponse]);

  // ---- Send helpers -------------------------------------------------------

  /**
   * Send a typed PlayerActionMessage to the server via the action channel.
   * The EventBusContext publishes it as a PLAYER_ACTION event on the WS.
   */
  const sendAction = useCallback(
    (action: PlayerActionMessage) => {
      if (!isConnected) {
        console.warn("[useGameLoop] Cannot send action — not connected");
        const err: ErrorResponse = {
          type: "error",
          payload: {
            code: "NOT_CONNECTED",
            message: "Not connected to the game server",
            hint: "Wait for the connection to establish before sending actions",
          },
        };
        handleResponse(err);
        return;
      }

      // Publish as PLAYER_ACTION on the action channel.
      // The server's WS handler forwards bus events from clients to EventBus.
      publish<PlayerActionMessage>(`session:${sessionId}:action`, "PLAYER_ACTION", action);
    },
    [isConnected, publish, sessionId, handleResponse]
  );

  // Typed convenience actions
  const actions: GameLoopActions = {
    attack: useCallback(
      (params: AttackParams) => sendAction({ type: "action", action: "attack", params }),
      [sendAction]
    ),
    move: useCallback(
      (params: MoveParams) => sendAction({ type: "action", action: "move", params }),
      [sendAction]
    ),
    dialogueChoice: useCallback(
      (params: DialogueChoiceParams) =>
        sendAction({ type: "action", action: "dialogue_choice", params }),
      [sendAction]
    ),
    freeText: useCallback(
      (params: FreeTextParams) => sendAction({ type: "action", action: "free_text", params }),
      [sendAction]
    ),
    useItem: useCallback(
      (params: UseItemParams) => sendAction({ type: "action", action: "use_item", params }),
      [sendAction]
    ),
    rest: useCallback(
      (params: RestParams) => sendAction({ type: "action", action: "rest", params }),
      [sendAction]
    ),
    customTool: useCallback(
      (params: CustomToolParams) => sendAction({ type: "action", action: "custom_tool", params }),
      [sendAction]
    ),
  };

  const clearHistory = useCallback(() => {
    setResponses([]);
    setLastResponse(null);
    setLastError(null);
    setLastActionResult(null);
    setLastStateUpdate(null);
    setLastNarrative(null);
  }, []);

  return {
    isConnected,
    connectionState: connectionState as GameLoopConnectionState,
    responses,
    lastResponse,
    lastError,
    lastActionResult,
    lastStateUpdate,
    lastNarrative,
    sendAction,
    actions,
    clearHistory,
  };
}
