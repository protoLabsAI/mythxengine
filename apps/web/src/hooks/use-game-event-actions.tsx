"use client";

/**
 * Game Event Actions (DISABLED)
 *
 * These CopilotKit actions are currently disabled because they use an incompatible
 * parameter format with CopilotKit v1.51.3+. To re-enable:
 * 1. Update to use Zod schemas instead of parameter arrays
 * 2. Test with the backend agent integration
 * 3. Set GAME_EVENT_ACTIONS_ENABLED = true
 */

import { useCopilotAction } from "@copilotkit/react-core";

/**
 * useGameEventActions - Stub for disabled game event rendering
 *
 * Currently registers no-op actions to satisfy React's Rules of Hooks.
 */
export function useGameEventActions() {
  // Register minimal no-op actions to satisfy Rules of Hooks
  useCopilotAction(
    {
      name: "showDiceRoll",
      description: "Disabled - Display a dice roll result",
      disabled: true,
      parameters: [],
      handler: () => {},
    },
    []
  );

  useCopilotAction(
    {
      name: "showTestOutcome",
      description: "Disabled - Display a test outcome",
      disabled: true,
      parameters: [],
      handler: () => {},
    },
    []
  );

  useCopilotAction(
    {
      name: "showAttackResult",
      description: "Disabled - Display an attack result",
      disabled: true,
      parameters: [],
      handler: () => {},
    },
    []
  );

  useCopilotAction(
    {
      name: "showCharacterUpdate",
      description: "Disabled - Display a character update",
      disabled: true,
      parameters: [],
      handler: () => {},
    },
    []
  );

  useCopilotAction(
    {
      name: "showStressChange",
      description: "Disabled - Display a stress change",
      disabled: true,
      parameters: [],
      handler: () => {},
    },
    []
  );

  useCopilotAction(
    {
      name: "showClockTick",
      description: "Disabled - Display a clock tick",
      disabled: true,
      parameters: [],
      handler: () => {},
    },
    []
  );
}
