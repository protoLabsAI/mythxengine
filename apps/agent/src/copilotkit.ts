/**
 * CopilotKit Integration Utilities
 *
 * Local implementations to avoid broken type exports in @copilotkit/sdk-js.
 * These functions set the same metadata flags that the SDK uses.
 */

import type { RunnableConfig } from "@langchain/core/runnables";
import { Annotation, MessagesAnnotation } from "@langchain/langgraph";

/**
 * CopilotKit action definition
 */
export interface CopilotKitAction {
  name: string;
  description?: string;
  parameters?: unknown[];
}

/**
 * CopilotKit context item
 */
export interface CopilotKitContextItem {
  description: string;
  value: string;
}

/**
 * CopilotKit properties annotation - actions and context from frontend
 *
 * This is a local implementation that mirrors what CopilotKitStateAnnotation
 * provides, but without the problematic type exports from the SDK.
 *
 * Includes MessagesAnnotation for proper LangGraph message handling.
 */
export const CopilotKitPropertiesAnnotation = Annotation.Root({
  ...MessagesAnnotation.spec,
  copilotkit: Annotation<{
    actions: CopilotKitAction[];
    context: CopilotKitContextItem[];
  }>({
    reducer: (_, val) => val,
    default: () => ({ actions: [], context: [] }),
  }),
});

export type CopilotKitProperties = typeof CopilotKitPropertiesAnnotation.State;

/**
 * Configure LangGraph to suppress CopilotKit message/tool emissions.
 *
 * We use the event bus for narrative delivery, so we don't want CopilotKit
 * trying to parse internal LangChain messages.
 */
export function copilotkitCustomizeConfig(
  baseConfig: RunnableConfig | undefined,
  options?: {
    emitMessages?: boolean;
    emitToolCalls?: boolean | string | string[];
  }
): RunnableConfig {
  const config = baseConfig || {};
  const metadata = { ...config.metadata };

  if (options?.emitMessages !== undefined) {
    metadata["copilotkit:emit-messages"] = options.emitMessages;
  }

  if (options?.emitToolCalls !== undefined) {
    metadata["copilotkit:emit-tool-calls"] = options.emitToolCalls;
  }

  return {
    ...config,
    metadata,
  };
}

/**
 * Convert CopilotKit actions to LangChain dynamic structured tools
 *
 * This is a simplified version that handles the action->tool conversion
 * without relying on the SDK's type exports.
 */
export function convertActionsToDynamicStructuredTools(
  actions: CopilotKitAction[]
): unknown[] {
  // For now, just return the actions as-is
  // The deep agent handles tools internally
  return actions;
}
