/**
 * Storage-backed Tool Context
 *
 * Creates a ToolContext using @rpg-mcp/storage (file-based)
 * instead of PayloadCMS.
 */

import type { ToolContext, GetRulesFunction } from "@rpg-mcp/types";
import type { StorageRoot } from "@rpg-mcp/storage";
import type { MemoryEventBus } from "./event-bus.js";
import { createEventBusAdapter } from "./event-bus.js";

const defaultGetRules: GetRulesFunction = async () => ({ rules: {} });

/**
 * Create a ToolContext backed by file-based storage.
 */
export function createStorageToolContext(
  storage: StorageRoot,
  eventBus: MemoryEventBus,
  options?: { getRules?: GetRulesFunction }
): ToolContext {
  return storage.toToolContext(
    options?.getRules ?? defaultGetRules,
    createEventBusAdapter(eventBus)
  );
}
