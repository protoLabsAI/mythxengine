/**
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

import { getToolRegistry } from "./registry";
import { getGameLoopContext } from "./context";
import { getEventBus, Channels, createEvent } from "../eventBus";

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

      if (!action || typeof action !== "object" || !("tool" in action)) {
        console.warn(`[GameLoop] Malformed action on ${channel}:`, action);
        return;
      }

      const { tool: toolName, input } = action as PlayerAction;

      console.log(`[GameLoop] Invoking tool "${toolName}" for session "${sessionId}"`);

      // Look up tool in registry
      const tool = registry.get(toolName);
      if (!tool) {
        console.error(`[GameLoop] Unknown tool: "${toolName}"`);
        eventBus.publish(Channels.state(sessionId), createEvent(
          "ACTION_REJECTED",
          Channels.state(sessionId),
          { error: `Unknown tool: ${toolName}`, tool: toolName },
          { type: "system" },
          sessionId
        ));
        return;
      }

      // Validate input with the tool's Zod schema
      const parseResult = tool.inputSchema.safeParse(input);
      if (!parseResult.success) {
        console.error(`[GameLoop] Invalid input for tool "${toolName}":`, parseResult.error.message);
        eventBus.publish(Channels.state(sessionId), createEvent(
          "ACTION_REJECTED",
          Channels.state(sessionId),
          { error: `Invalid input: ${parseResult.error.message}`, tool: toolName },
          { type: "system" },
          sessionId
        ));
        return;
      }

      // Publish ACTION_PROCESSING before invoking so clients know it's in flight
      eventBus.publish(Channels.state(sessionId), createEvent(
        "ACTION_PROCESSING",
        Channels.state(sessionId),
        { tool: toolName, input: parseResult.data },
        { type: "system" },
        sessionId
      ));

      try {
        // Invoke the tool handler directly
        const result = await tool.handler(parseResult.data, ctx);

        // Publish result to state channel so clients and WS subscribers receive it
        eventBus.publish(Channels.state(sessionId), createEvent(
          "ACTION_RESOLVED",
          Channels.state(sessionId),
          { tool: toolName, result },
          { type: "server" },
          sessionId
        ));

        console.log(`[GameLoop] Tool "${toolName}" completed for session "${sessionId}"`);
      } catch (err) {
        console.error(`[GameLoop] Tool "${toolName}" failed for session "${sessionId}":`, err);

        eventBus.publish(Channels.state(sessionId), createEvent(
          "ACTION_REJECTED",
          Channels.state(sessionId),
          {
            error: err instanceof Error ? err.message : String(err),
            tool: toolName,
          },
          { type: "system" },
          sessionId
        ));
      }
    }
  );

  _unsubscribers.push(unsubActions);
  console.log("[GameLoop] Started — listening on session:*:action");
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

  console.log("[GameLoop] Stopped");
}

/**
 * Whether the game loop service is currently running.
 */
export function isGameLoopRunning(): boolean {
  return _started;
}
