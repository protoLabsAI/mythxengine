/**
 * Game Loop Tool Registry
 *
 * Maps all shared tools by name for O(1) lookup by the game loop service.
 * Built once at startup from allSharedTools.
 */

import { allSharedTools } from "@mythxengine/tools";

/**
 * A shared tool with erased generic types for registry storage.
 * We only need name, description, inputSchema (for validation), and handler.
 */
export type AnySharedTool = (typeof allSharedTools)[number];

/**
 * Registry mapping tool name -> SharedToolDefinition
 */
export type ToolRegistry = Map<string, AnySharedTool>;

// Singleton registry instance
let _registry: ToolRegistry | null = null;

/**
 * Build and return the singleton tool registry.
 *
 * Maps all 116+ shared tools by name. Safe to call multiple times —
 * the registry is built only once.
 */
export function getToolRegistry(): ToolRegistry {
  if (!_registry) {
    _registry = new Map<string, AnySharedTool>();

    for (const tool of allSharedTools) {
      if (_registry.has(tool.name)) {
        console.warn(`[GameLoop:Registry] Duplicate tool name: ${tool.name} — overwriting`);
      }
      _registry.set(tool.name, tool);
    }

    console.log(`[GameLoop:Registry] Registered ${_registry.size} tools`);
  }

  return _registry;
}

/**
 * Look up a single tool by name. Returns undefined if not found.
 */
export function getTool(name: string): AnySharedTool | undefined {
  return getToolRegistry().get(name);
}
