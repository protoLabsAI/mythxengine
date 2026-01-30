/**
 * RPG-Specific Middleware
 *
 * Custom middleware for RPG-specific tool delegation.
 * Intercepts certain tool calls and delegates to deterministic StateGraph subagents.
 */

import {
  combatResolverGraph,
  stateToOutput as combatStateToOutput,
  type CombatResolverInput,
} from "../subagents/combat-resolver.js";
import type { SessionState } from "@rpg-mcp/types";

/**
 * Configuration for the RPG Combat Middleware
 */
export interface RPGCombatMiddlewareConfig {
  sessionLoader: (id: string) => Promise<SessionState | null>;
  sessionSaver?: (session: SessionState) => Promise<void>;
}

/**
 * Result of a tool interception
 */
export interface ToolInterceptResult {
  intercepted: boolean;
  result?: unknown;
}

/**
 * Middleware that intercepts attack tool calls and delegates to combat-resolver StateGraph.
 */
export class RPGCombatMiddleware {
  readonly name = "rpg-combat";
  readonly tools: unknown[] = [];

  private sessionLoader: (id: string) => Promise<SessionState | null>;
  private sessionSaver?: (session: SessionState) => Promise<void>;

  constructor(config: RPGCombatMiddlewareConfig) {
    this.sessionLoader = config.sessionLoader;
    this.sessionSaver = config.sessionSaver;
  }

  /**
   * Intercept attack tool calls and delegate to combat resolver
   */
  async beforeToolCall(
    toolName: string,
    args: unknown
  ): Promise<ToolInterceptResult> {
    if (toolName !== "attack") {
      return { intercepted: false };
    }

    const attackArgs = args as CombatResolverInput;

    const initialState = {
      sessionId: attackArgs.sessionId,
      attackerId: attackArgs.attackerId,
      defenderId: attackArgs.defenderId,
      weaponIndex: attackArgs.weaponIndex ?? 0,
      advantageSources: attackArgs.advantageSources ?? [],
      disadvantageSources: attackArgs.disadvantageSources ?? [],
      damageType: attackArgs.damageType ?? "physical",
      session: null,
      attacker: null,
      defender: null,
      weapon: null,
      rng: null,
      attackResult: null,
      defenderHpBefore: 0,
      defenderHpAfter: 0,
      isDead: false,
      deathChoice: null,
      error: null,
    };

    try {
      const result = await combatResolverGraph.invoke(initialState, {
        configurable: {
          sessionLoader: this.sessionLoader,
          sessionSaver: this.sessionSaver,
        },
      });

      const output = combatStateToOutput(result);

      return {
        intercepted: true,
        result: output,
      };
    } catch (error) {
      // If interrupted (e.g., death choice), propagate the interrupt
      if (error && typeof error === "object" && "name" in error) {
        const err = error as { name: string };
        if (err.name === "GraphInterrupt") {
          throw error;
        }
      }

      return {
        intercepted: true,
        result: {
          success: false,
          hit: false,
          attackRoll: { natural: 0, total: 0 },
          defenderHpBefore: 0,
          defenderHpAfter: 0,
          isDead: false,
          error: `Combat resolution failed: ${error}`,
        },
      };
    }
  }
}

/**
 * Factory function to create RPG combat middleware
 */
export function createRPGCombatMiddleware(
  config: RPGCombatMiddlewareConfig
): RPGCombatMiddleware {
  return new RPGCombatMiddleware(config);
}
