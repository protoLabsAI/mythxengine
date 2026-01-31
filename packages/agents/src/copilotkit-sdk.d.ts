/**
 * Ambient module declaration for @copilotkit/sdk-js/langgraph
 *
 * The @copilotkit/sdk-js package lacks type declarations for the langgraph submodule.
 * This provides proper type safety without relying on @ts-expect-error.
 *
 * See docs/dev/langgraph/known-issues.md for details.
 */

declare module "@copilotkit/sdk-js/langgraph" {
  import type { Middleware } from "langchain";
  import type { RunnableConfig } from "@langchain/core/runnables";

  /**
   * CopilotKit middleware for LangGraph integration
   * Enables CopilotKit frontend integration with LangGraph agents
   */
  export const copilotkitMiddleware: Middleware;

  /**
   * Emit state updates to CopilotKit frontend
   * @param config - The runnable config from LangGraph
   * @param state - The state to emit to the frontend
   */
  export function copilotkitEmitState(
    config: RunnableConfig,
    state: Record<string, unknown>
  ): Promise<void>;
}
