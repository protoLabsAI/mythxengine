/**
 * ⚠️ PARKED — not wired into the play flow.
 *
 * The chat-first /api/chat route is the canonical entry point today.
 * This server-side action dispatcher exists for the page-based scene
 * UX (see `components/views/GameLoopView.tsx` for the long-term vision).
 * Action channel is live and tests run, but no production caller
 * publishes to `session:*:action` — this whole subtree is on hold until
 * the chat loop is dialed in.
 *
 * Don't delete on a dead-code sweep. Don't extend on a feature push.
 *
 * Game Loop Service
 *
 * Server-side orchestrator that:
 * 1. Holds a tool registry (Map<string, SharedToolDefinition>) from allSharedTools
 * 2. Accepts player actions via EventBus action channel
 * 3. Invokes tools directly via tool.handler(input, ctx)
 * 4. Publishes state changes to EventBus after tool execution
 *
 * Runs as a singleton service within the Next.js custom server.
 */

import type { ToolContext } from "@mythxengine/types";
import { getToolRegistry } from "./registry";
import { getGameLoopContext } from "./context";
import { getEventBus, Channels, createEvent } from "../eventBus";
import { triggerNarration } from "./narrator";
import { publishStateSync } from "./sync";
import {
  startAutoMode,
  stopAutoMode,
  applyAutoModeCommand,
  stopAllAutoMode,
  type AutoModeControlMessage,
} from "./auto-mode";
import { publishTurnChanged, isTurnTool, checkTurnAllowed } from "./turns";
import { routeActionToTool } from "./handlers";
import type { PlayerActionMessage } from "./protocol";

/**
 * Player action message payload received from the action channel
 */
export interface PlayerAction {
  /** Tool name to invoke */
  tool: string;
  /** Input data passed to the tool handler */
  input: unknown;
  /** Session context */
  sessionId: string;
  /** Optional actor performing the action */
  actorId?: string;
}

// Track subscriptions so we can clean up on shutdown
const _unsubscribers: Array<() => void> = [];
let _started = false;

/**
 * Start the game loop service singleton.
 *
 * Subscribes to the pattern `session:*:action` so it receives player
 * actions from all sessions. Safe to call multiple times — starts only once.
 */
export function startGameLoop(): void {
  if (_started) {
    console.log("[GameLoop] Already running, skipping start");
    return;
  }
  _started = true;

  // Eagerly initialize the registry and context at startup
  const registry = getToolRegistry();
  const ctx = getGameLoopContext();
  const eventBus = getEventBus();

  console.log(`[GameLoop] Starting with ${registry.size} registered tools`);

  // Subscribe to all session action channels using pattern matching
  const unsubActions = eventBus.psubscribe<PlayerAction>(
    "session:*:action",
    async (channel, event) => {
      // Derive sessionId from the channel (session:<id>:action)
      const parts = channel.split(":");
      const sessionId = parts[1] ?? event.sessionId ?? "unknown";

      const action = event.payload;

      if (!action || typeof action !== "object") {
        console.warn(`[GameLoop] Malformed action on ${channel}:`, action);
        return;
      }

      // Normalize payload: accept both PlayerAction format ({ tool, input })
      // and PlayerActionMessage format ({ type: "action", action: "attack", params: {...} })
      const rawAction = action as unknown as Record<string, unknown>;
      let toolName: string;
      let input: unknown;

      if ("tool" in rawAction) {
        // Already in PlayerAction format (from auto-mode, narrator, etc.)
        const pa = action as PlayerAction;
        toolName = pa.tool;
        input = pa.input;
      } else if (rawAction.type === "action" && typeof rawAction.action === "string") {
        // PlayerActionMessage format from useGameLoop client hook
        const routed = routeActionToTool(action as unknown as PlayerActionMessage, sessionId);
        toolName = routed.toolName;
        input = routed.input;
      } else {
        console.warn(`[GameLoop] Malformed action on ${channel}:`, action);
        return;
      }

      // Check turn enforcement — reject actions from out-of-turn players
      // (system tools like set_play_mode are always allowed)
      const actorId = (action as PlayerAction).actorId;
      const SYSTEM_TOOLS = new Set(["set_play_mode", "start_turns", "end_turns", "advance_turn"]);
      if (actorId && !SYSTEM_TOOLS.has(toolName)) {
        const turnCheck = checkTurnAllowed(sessionId, actorId);
        if (!turnCheck.allowed) {
          console.log(
            `[GameLoop] Turn rejected for "${actorId}" — waiting for "${turnCheck.currentPlayerName}"`
          );
          eventBus.publish(
            Channels.state(sessionId),
            createEvent(
              "ACTION_REJECTED",
              Channels.state(sessionId),
              {
                error:
                  turnCheck.reason ?? `Not your turn. Waiting for ${turnCheck.currentPlayerName}.`,
                tool: toolName,
              },
              { type: "system" },
              sessionId
            )
          );
          return;
        }
      }

      console.log(`[GameLoop] Invoking tool "${toolName}" for session "${sessionId}"`);

      // Look up tool in registry
      const tool = registry.get(toolName);
      if (!tool) {
        console.error(`[GameLoop] Unknown tool: "${toolName}"`);
        eventBus.publish(
          Channels.state(sessionId),
          createEvent(
            "ACTION_REJECTED",
            Channels.state(sessionId),
            { error: `Unknown tool: ${toolName}`, tool: toolName },
            { type: "system" },
            sessionId
          )
        );
        return;
      }

      // Validate input with the tool's Zod schema.
      // We use parse() for validation but pass the raw input to handler
      // because the union of all tool schemas creates an unresolvable
      // intersection type. Runtime validation is still enforced.
      let validatedInput: unknown;
      try {
        validatedInput = tool.inputSchema.parse(input);
      } catch (parseError) {
        const message = parseError instanceof Error ? parseError.message : String(parseError);
        console.error(`[GameLoop] Invalid input for tool "${toolName}":`, message);
        eventBus.publish(
          Channels.state(sessionId),
          createEvent(
            "ACTION_REJECTED",
            Channels.state(sessionId),
            { error: `Invalid input: ${message}`, tool: toolName },
            { type: "system" },
            sessionId
          )
        );
        return;
      }

      // Publish ACTION_PROCESSING before invoking so clients know it's in flight
      eventBus.publish(
        Channels.state(sessionId),
        createEvent(
          "ACTION_PROCESSING",
          Channels.state(sessionId),
          { tool: toolName, input: validatedInput },
          { type: "system" },
          sessionId
        )
      );

      try {
        // Invoke the tool handler directly — cast through unknown because
        // the registry stores a union of all tool types and TS can't narrow
        // the handler's input type from a dynamic lookup. Zod validation
        // above guarantees the input matches the tool's schema at runtime.
        const handler = tool.handler as (input: unknown, ctx: ToolContext) => Promise<unknown>;
        const result = await handler(validatedInput, ctx);

        // Publish result to state channel so clients and WS subscribers receive it
        eventBus.publish(
          Channels.state(sessionId),
          createEvent(
            "ACTION_RESOLVED",
            Channels.state(sessionId),
            { tool: toolName, result },
            { type: "server" },
            sessionId
          )
        );

        // Publish tool-specific interrupt events for the player input request flow.
        // These allow GameChatMessages to subscribe to PLAYER_INPUT_REQUESTED and
        // render inline action forms or "Waiting for [name]..." indicators.
        if (toolName === "request_player_input") {
          eventBus.publish(
            Channels.interrupt(sessionId),
            createEvent(
              "PLAYER_INPUT_REQUESTED",
              Channels.interrupt(sessionId),
              result,
              { type: "server" },
              sessionId
            )
          );
        }
        if (toolName === "submit_player_action") {
          eventBus.publish(
            Channels.interrupt(sessionId),
            createEvent(
              "PLAYER_ACTION_SUBMITTED",
              Channels.interrupt(sessionId),
              result,
              { type: "server" },
              sessionId
            )
          );
        }

        // Publish atomic STATE_SYNC so all connected clients receive the full,
        // consistent game state after every tool execution (multiplayer sync).
        publishStateSync(sessionId);

        // Trigger narrative generation asynchronously — game state is already
        // published above and must not wait for the AI narrative call.
        triggerNarration(sessionId, toolName, result, ctx);

        // If a turn tool was invoked, publish TURN_CHANGED so UI components
        // receive the updated turn snapshot immediately after execution.
        if (isTurnTool(toolName)) {
          publishTurnChanged(sessionId);
        }

        // If set_play_mode was invoked, start or stop auto-mode based on result
        if (toolName === "set_play_mode") {
          const output = result as { currentMode?: string };
          if (output?.currentMode === "auto") {
            startAutoMode(sessionId);
          } else if (output?.currentMode === "interactive") {
            stopAutoMode(sessionId);
          }
        }

        console.log(`[GameLoop] Tool "${toolName}" completed for session "${sessionId}"`);
      } catch (err) {
        console.error(`[GameLoop] Tool "${toolName}" failed for session "${sessionId}":`, err);

        eventBus.publish(
          Channels.state(sessionId),
          createEvent(
            "ACTION_REJECTED",
            Channels.state(sessionId),
            {
              error: err instanceof Error ? err.message : String(err),
              tool: toolName,
            },
            { type: "system" },
            sessionId
          )
        );
      }
    }
  );

  _unsubscribers.push(unsubActions);

  // Subscribe to auto-mode control channel for explicit start/stop/pause/resume
  // Channel: session:<id>:automode
  // Payload: { command: "start"|"stop"|"pause"|"resume"; tickIntervalMs?: number }
  const unsubAutoMode = eventBus.psubscribe<AutoModeControlMessage>(
    "session:*:automode",
    (channel, event) => {
      const parts = channel.split(":");
      const sessionId = parts[1] ?? "unknown";
      const message = event.payload;

      if (!message || typeof message !== "object" || !("command" in message)) {
        console.warn(`[GameLoop] Malformed auto-mode control message on ${channel}:`, message);
        return;
      }

      console.log(`[GameLoop] Auto-mode command "${message.command}" for session "${sessionId}"`);
      applyAutoModeCommand(sessionId, message as AutoModeControlMessage);
    }
  );

  _unsubscribers.push(unsubAutoMode);
  console.log("[GameLoop] Started — listening on session:*:action and session:*:automode");
}

/**
 * Stop the game loop service and clean up all subscriptions.
 */
export function stopGameLoop(): void {
  if (!_started) return;

  for (const unsub of _unsubscribers) {
    unsub();
  }
  _unsubscribers.length = 0;
  _started = false;

  // Stop all auto-mode sessions on shutdown
  stopAllAutoMode();

  console.log("[GameLoop] Stopped");
}

/**
 * Whether the game loop service is currently running.
 */
export function isGameLoopRunning(): boolean {
  return _started;
}
